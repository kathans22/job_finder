import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { row } from './entities.mjs'
import { providerSettings, readEligible } from '../../backend/src/repositories/providers.ts'
import { reserve, authorizeDispatch, settle } from '../../backend/src/repositories/accounting.ts'

async function configure(admin, { a, keyless }) {
  await admin.query("UPDATE search_settings SET permitted_modes=ARRAY['web'],concurrency=2")
  await admin.query('UPDATE search_provider_connections SET enabled=true WHERE id IN ($1,$2)', [
    a.id,
    keyless.id
  ])
  await admin.query(
    'UPDATE search_connection_modes SET expected_scopes=2 WHERE connection_id IN ($1,$2)',
    [a.id, keyless.id]
  )
  const key = (
    await row(
      admin,
      `INSERT INTO provider_keys(category,provider,search_connection_id,preset,endpoint_ref,
    billing_owner,label,priority,enabled) VALUES('SEARCH','SEARCH',$1,$2,$3,$4,'fixture',2,true) RETURNING id`,
      [a.id, a.preset, a.endpoint_ref, a.billing_owner]
    )
  ).id
  await admin.query("INSERT INTO credential_versions(key_id,version,last_four) VALUES($1,1,'4444')", [
    key
  ])
  const windows = []
  for (const c of [a, keyless]) {
    for (const dimension of ['daily', 'monthly']) {
      const scope = (
        await row(
          admin,
          `INSERT INTO provider_quota_scopes(billing_owner,product,unit,dimension,group_ref,
        reset_kind,pricing_evidence,evidence_expires_at,free_verified,request_bound,permit_limit)
        VALUES($1,'fixture','unit',$2,gen_random_uuid(),'PERIODIC',gen_random_uuid(),now()+interval '1 hour',true,1,2)
        RETURNING id`,
          [c.billing_owner, dimension]
        )
      ).id
      await admin.query(
        'INSERT INTO connection_scopes(billing_owner,scope_id,search_connection_id) VALUES($1,$2,$3)',
        [c.billing_owner, scope, c.id]
      )
      if (c === a)
        await admin.query('INSERT INTO key_scopes VALUES($1,$2,$3)', [c.billing_owner, scope, key])
      const w = await row(
        admin,
        `INSERT INTO quota_windows(scope_id,dimension,starts_at,ends_at,timezone,reset_rule,limit_amount)
        VALUES($1,$2,now()-interval '1 day',now()+interval '1 hour','UTC','fixture',10) RETURNING id`,
        [scope, dimension]
      )
      if (c === a) windows.push(w.id)
    }
  }
  return { windows: windows.sort(), key }
}

// Synchronize at the actual PostgreSQL row wait, not a scheduling assumption.
async function blockedCall(admin, tx, lock, call, whileBlocked) {
  await admin.query('BEGIN')
  const arrived = Promise.withResolvers()
  let result
  try {
    await lock()
    result = tx(async (c) => {
      arrived.resolve((await row(c, 'SELECT pg_backend_pid() AS pid')).pid)
      return call(c)
    }).then(
      () => 'accepted',
      (e) => e.reason
    )
    const pid = await Promise.race([arrived.promise, result.then(() => null)])
    assert.ok(pid)
    const start = performance.now()
    for (;;) {
      const { waiting } = await row(
        admin,
        'SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting',
        [pid]
      )
      if (waiting) break
      assert.ok(performance.now() - start < 850, 'required PostgreSQL wait was not observed')
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await whileBlocked()
    await admin.query('COMMIT')
  } catch (error) {
    await admin.query('ROLLBACK')
    throw error
  }
  assert.equal(await result, 'STALE')
}

async function expiry(admin, tx, h, window) {
  const stale = { ...h, lease: { ...h.lease } }
  const snapshot = async () =>
    row(
      admin,
      `SELECT provider_requests_count,attempts_used,
    (SELECT count(*) FROM provider_request_attempts WHERE operation_id=$1) AS attempts,
    (SELECT count(*) FROM quota_debits WHERE attempt_id=$2) AS debits,
    (SELECT count(*) FROM quota_permits WHERE attempt_id=$2) AS permits
    FROM search_runs r JOIN provider_operations o ON o.run_id=r.id WHERE o.id=$1`,
      [h.op, h.attempt]
    )
  const before = await snapshot()
  await admin.query(
    "UPDATE search_runs SET lease_expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=$1",
    [h.lease.run]
  )
  const start = performance.now()
  await blockedCall(
    admin,
    tx,
    () =>
      admin.query(
        'SELECT id FROM provider_quota_scopes WHERE id=(SELECT scope_id FROM quota_windows WHERE id=$1) FOR UPDATE',
        [window]
      ),
    (c) => reserve(c, stale),
    () =>
      admin.query(
        'SELECT pg_sleep(greatest(0,extract(epoch FROM lease_expires_at-clock_timestamp())+0.025)) FROM search_runs WHERE id=$1',
        [h.lease.run]
      )
  )
  console.log('TEST-017 observed scope wait through expiry ms', Math.round(performance.now() - start))
  h.lease.fence = randomUUID()
  await admin.query(
    "UPDATE search_runs SET execution_token=$2,lease_expires_at=clock_timestamp()+interval '60 seconds' WHERE id=$1",
    [h.lease.run, h.lease.fence]
  )
  await assert.rejects(
    tx((c) => reserve(c, stale)),
    { reason: 'STALE' }
  )
  assert.deepEqual(await snapshot(), before)
}

async function swapScope(admin, tx, h, window) {
  const original = (await row(admin, 'SELECT scope_id FROM quota_windows WHERE id=$1', [window]))
    .scope_id
  const replacement = randomUUID()
  const move = async (from, to) => {
    await admin.query('UPDATE connection_scopes SET scope_id=$2 WHERE scope_id=$1', [from, to])
    await admin.query('UPDATE key_scopes SET scope_id=$2 WHERE scope_id=$1', [from, to])
  }
  await blockedCall(
    admin,
    tx,
    () => admin.query('SELECT id FROM search_provider_connections WHERE id=$1 FOR UPDATE', [h.route.id]),
    (c) => authorizeDispatch(c, h),
    async () => {
      await admin.query(
        `INSERT INTO provider_quota_scopes(id,billing_owner,product,unit,dimension,group_ref,reset_kind,
        pricing_evidence,evidence_expires_at,free_verified,request_bound,permit_limit)
        SELECT $2,billing_owner,product,unit,dimension,gen_random_uuid(),reset_kind,pricing_evidence,
          evidence_expires_at,free_verified,request_bound,permit_limit FROM provider_quota_scopes WHERE id=$1`,
        [original, replacement]
      )
      await admin.query(
        `INSERT INTO quota_windows(scope_id,dimension,starts_at,ends_at,timezone,reset_rule,limit_amount)
        SELECT $2,dimension,starts_at,ends_at,timezone,reset_rule,limit_amount FROM quota_windows WHERE id=$1`,
        [window, replacement]
      )
      await move(original, replacement)
    }
  )
  assert.equal(
    (await row(admin, 'SELECT state FROM provider_request_attempts WHERE id=$1', [h.attempt])).state,
    'RESERVED'
  )
  assert.equal(
    (
      await row(admin, "SELECT count(*) FROM quota_debits WHERE attempt_id=$1 AND state='RESERVED'", [
        h.attempt
      ])
    ).count,
    '2'
  )
  await move(replacement, original)
  console.log('TEST-017 concurrent equal-count scope substitution rejected')
}

export async function accountingCases(admin, tx, fixture) {
  const { a, otherKey, lease, operation, keyless } = fixture
  assert.equal((await tx(providerSettings)).mode, 'FREE_ONLY')
  assert.deepEqual(await tx((c) => readEligible(c, 'web')), [])
  const { windows, key } = await configure(admin, fixture)
  const routes = await tx((c) => readEligible(c, 'web'))
  const route = routes.find((r) => r.id === a.id)
  assert.equal(route.key_id, key)
  const make = async (text) => ({
    lease,
    op: await operation(text, 1),
    attempt: randomUUID(),
    route,
    bound: '1'
  })
  const hold = (h) => tx((c) => reserve(c, h))
  const dispatch = (h) => tx((c) => authorizeDispatch(c, h))
  const pay = (h, v, receipt, state) => tx((c) => settle(c, h.lease, h.attempt, v, receipt, state))
  const first = await make('one'),
    second = await make('two')
  const noKey = routes.find((r) => r.id === keyless.id)
  for (const forged of [
    { ...route, key_id: otherKey },
    { ...route, endpoint_ref: randomUUID() },
    { ...route, version: 2 },
    { ...noKey, key_id: key, version: 1 }
  ]) {
    await assert.rejects(hold({ ...first, route: forged }), { reason: 'DENIED' })
  }
  const totals = async () =>
    (
      await admin.query(
        `SELECT reserved,confirmed,uncertain FROM quota_windows
    WHERE id=ANY($1) ORDER BY id`,
        [windows]
      )
    ).rows
  const initial = await totals()
  await expiry(admin, tx, first, windows[0])
  await admin.query('UPDATE quota_windows SET limit_amount=0 WHERE id=$1', [windows[1]])
  await assert.rejects(hold(first), { reason: 'CAPACITY' })
  assert.deepEqual(await totals(), initial)
  assert.equal(
    (await row(admin, 'SELECT attempts_used FROM provider_operations WHERE id=$1', [first.op]))
      .attempts_used,
    '0'
  )
  const race = async (x, y) => {
    const pair = await Promise.allSettled([hold(x), hold(y)])
    assert.equal(pair.filter((r) => r.status === 'fulfilled').length, 1)
    assert.equal(pair.find((r) => r.status === 'rejected').reason.reason, 'CAPACITY')
    const winner = pair[0].status === 'fulfilled' ? x : y
    assert.equal(await hold(winner), winner.attempt)
    assert.ok((await totals()).every((w) => w.reserved === '1'))
    return winner
  }
  await admin.query('UPDATE quota_windows SET limit_amount=1 WHERE id=ANY($1)', [windows])
  const winner = await race(first, second)
  await swapScope(admin, tx, winner, windows[1])
  await admin.query('UPDATE provider_keys SET enabled=false WHERE id=$1', [key])
  await assert.rejects(dispatch(winner), { reason: 'DENIED' })
  await pay(winner, 1, randomUUID(), 'RELEASED')
  await admin.query('UPDATE provider_keys SET enabled=true WHERE id=$1', [key])
  await admin.query('UPDATE quota_windows SET limit_amount=10 WHERE id=ANY($1)', [windows])
  await admin.query(
    `UPDATE provider_quota_scopes SET permit_limit=1 WHERE id IN
    (SELECT scope_id FROM quota_windows WHERE id=ANY($1))`,
    [windows]
  )
  const extra = await make('expired permit')
  await admin.query(
    'UPDATE provider_quota_scopes SET free_verified=false WHERE id=(SELECT scope_id FROM quota_windows WHERE id=$1)',
    [windows[1]]
  )
  await assert.rejects(hold(extra), { reason: 'DENIED' })
  await admin.query(
    'UPDATE provider_quota_scopes SET free_verified=true WHERE id=(SELECT scope_id FROM quota_windows WHERE id=$1)',
    [windows[1]]
  )
  await admin.query(
    'UPDATE quota_windows SET reported_remaining=0,reported_at=now(),synchronized_at=now() WHERE id=$1',
    [windows[1]]
  )
  await assert.rejects(hold(extra), { reason: 'CAPACITY' })
  await admin.query('UPDATE quota_windows SET reported_remaining=null WHERE id=$1', [windows[1]])
  await hold(extra)
  await admin.query(
    "UPDATE quota_permits SET lease_until=clock_timestamp()-interval '1 second' WHERE attempt_id=$1",
    [extra.attempt]
  )
  await assert.rejects(dispatch(extra), { reason: 'STALE' })
  await pay(extra, 1, randomUUID(), 'RELEASED')
  const third = await make('three'),
    fourth = await make('four')
  const success = await race(third, fourth)
  await dispatch(success)
  await assert.rejects(dispatch(success), { reason: 'STALE' })
  await pay(success, 1, randomUUID(), 'UNCERTAIN')
  assert.ok((await totals()).every((w) => w.uncertain === '1' && w.confirmed === '0'))
  await assert.rejects(
    pay({ ...success, lease: { ...lease, fence: randomUUID() } }, 2, randomUUID(), 'CONFIRMED'),
    { reason: 'STALE' }
  )
  const receipt = randomUUID()
  const confirmed = await Promise.all([
    pay(success, 2, receipt, 'CONFIRMED'),
    pay(success, 2, receipt, 'CONFIRMED')
  ])
  assert.deepEqual(confirmed.sort(), [false, true])
  assert.ok(
    (await totals()).every((w) => w.uncertain === '0' && w.confirmed === '1' && w.reserved === '0')
  )
  const next = await make('five')
  next.route = noKey
  await hold(next)
  await admin.query(
    "UPDATE search_provider_connections SET verified_at=now()-interval '1 day',expires_at=now()-interval '1 second' WHERE id=$1",
    [keyless.id]
  )
  await assert.rejects(dispatch(next), { reason: 'DENIED' })
  await admin.query(
    "UPDATE search_provider_connections SET verified_at=now(),expires_at=now()+interval '1 hour' WHERE id=$1",
    [keyless.id]
  )
  await dispatch(next)
  await pay(next, 1, randomUUID(), 'CONFIRMED')
  console.log(
    'TEST-017 binding denials, multi-window rollback, quota and permit contention, dispatch and settlement passed'
  )
  const expireSettlement = async () => {
    // After the earlier committed batches, exercise loss of the original worker during settlement.
    const pending = await make('expired settlement')
    await hold(pending)
    await dispatch(pending)
    const frozen = await totals()
    const oldFence = lease.fence
    await admin.query(
      "UPDATE search_runs SET lease_expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=$1",
      [lease.run]
    )
    await blockedCall(
      admin,
      tx,
      () =>
        admin.query(
          'SELECT id FROM provider_quota_scopes WHERE id=(SELECT scope_id FROM quota_windows WHERE id=$1) FOR UPDATE',
          [windows[0]]
        ),
      (c) => settle(c, lease, pending.attempt, 1, randomUUID(), 'CONFIRMED'),
      () =>
        admin.query(
          'SELECT pg_sleep(greatest(0,extract(epoch FROM lease_expires_at-clock_timestamp())+0.025)) FROM search_runs WHERE id=$1',
          [lease.run]
        )
    )
    const replacement = randomUUID()
    await admin.query(
      "UPDATE search_runs SET execution_token=$2,lease_expires_at=clock_timestamp()+interval '60 seconds' WHERE id=$1",
      [lease.run, replacement]
    )
    for (const fence of [oldFence, replacement]) {
      await assert.rejects(
        tx((c) => settle(c, { ...lease, fence }, pending.attempt, 1, randomUUID(), 'CONFIRMED')),
        { reason: fence === oldFence ? 'STALE' : 'DENIED' }
      )
    }
    assert.deepEqual(await totals(), frozen)
    assert.equal(
      (await row(admin, 'SELECT state FROM provider_request_attempts WHERE id=$1', [pending.attempt]))
        .state,
      'DISPATCHED'
    )
    console.log('TEST-017 expired settlement, reassignment and retained exposure passed')
  }
  return { success, next, expireSettlement }
}
