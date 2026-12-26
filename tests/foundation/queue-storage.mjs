import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { row, denied } from './entities.mjs'
import * as db from '../../backend/src/repositories/dispatch.ts'
import { databasePool } from '../../backend/src/db/pool.ts'
import { transaction } from '../../backend/src/db/transaction.ts'

export async function queueStorage(ctx) {
  const { owner, reader, runtimeUrl, project, bindings } = ctx
  // The preceding delivery race intentionally leaves an active slot. Keep its run untouched.
  await owner.query('UPDATE profiles SET active=false WHERE active')
  await owner.query('INSERT INTO profiles DEFAULT VALUES')
  const { profile, rev } = await row(
    owner,
    'SELECT id AS profile,(SELECT revision::text FROM website_registry_state) AS rev FROM profiles WHERE active'
  )
  const { id: scope } = await row(
    owner,
    `INSERT INTO provider_quota_scopes(billing_owner,product,unit,dimension,group_ref,reset_kind)
 VALUES($1,'fixture','operation','synthetic',gen_random_uuid(),'ONE_TIME') RETURNING id`,
    [bindings.keyless.billing_owner]
  )
  const { id: windowId } = await row(
    owner,
    `INSERT INTO quota_windows(scope_id,dimension,starts_at,timezone,reset_rule,limit_amount)
 VALUES($1,'synthetic',now(),'UTC','mock',1000) RETURNING id`,
    [scope]
  )
  await owner.query('UPDATE search_provider_connections SET enabled=false WHERE enabled')
  const binding = randomUUID()
  await owner.query(
    'INSERT INTO execution.fixture(namespace,binding,profile,connection_id,window_id) VALUES($1,$2,$3,$4,$5)',
    [project, binding, profile, bindings.keyless.id, windowId]
  )
  const pool = databasePool(runtimeUrl)
  const tx = (work) => transaction(pool, work)
  const worker = await db.register(reader, project, binding)
  const digest = 'd'.repeat(64)
  const submit = (run = randomUUID(), due) => db.submitFixture(reader, profile, run, rev, digest, due)
  const next = async (lane = 'search') => (await db.listDue(reader, worker, lane))[0]
  const claim = (t, lane = 'search') => db.claimAction(reader, worker, lane, t)
  const finish = (a, mode = 'finish', ref) => db.transition(reader, worker, a, mode, ref)
  const settle = async () => {
    const t = await next('maintenance')
    assert.equal(t.action, 'SETTLE')
    const a = await claim(t, 'maintenance')
    await finish(a)
    await assert.rejects(finish(a), { code: 'JF001' })
  }
  const ledger = () =>
    row(owner, 'SELECT reserved::int,confirmed::int,uncertain::int FROM quota_windows WHERE id=$1', [
      windowId
    ])
  const expire = (i) =>
    owner.query(
      "UPDATE execution.queue_actions SET lease_until=now()-interval '1 second',inspect_at=now() WHERE intent=$1",
      [i]
    )
  const dueNow = (run) =>
    owner.query('UPDATE dispatch_intents SET available_at=clock_timestamp() WHERE run_id=$1', [run])
  const state = (run) =>
    row(owner, 'SELECT status,provider_requests_count::int AS count FROM search_runs WHERE id=$1', [run])
  try {
    await denied(reader, 'SELECT * FROM execution.fixture', [], '42501')
    await denied(reader, 'SELECT execution.resolve(gen_random_uuid())', [], '42501')
    await denied(reader, 'SELECT execution.register($1,gen_random_uuid())', [project], '42501')
    const run = randomUUID()
    await reader.query('BEGIN')
    await submit(run)
    await reader.query('ROLLBACK')
    assert.equal((await owner.query('SELECT id FROM search_runs WHERE id=$1', [run])).rowCount, 0)
    await submit(run)
    assert.equal(await submit(run), run)
    await assert.rejects(submit(), { code: '23505' })
    const t = await next()
    assert.equal(await claim({ ...t, generation: 2 }), null)
    assert.equal(await claim(t, 'delivery'), null)
    const claims = await Promise.all([1, 2].map(() => tx((c) => db.claimAction(c, worker, 'search', t))))
    assert.equal(claims.filter(Boolean).length, 1)
    const lease = claims.find(Boolean)
    assert.equal(await db.ack(reader, worker, t), false)
    await denied(reader, 'SELECT repository.renew($1,$2,$3)', [profile, run, lease.fence], 'JF001')
    await finish(lease, 'beat')
    // Withdrawal of approval after claim must block the authorized action.
    await owner.query("UPDATE search_provider_connections SET evidence_state='PENDING' WHERE id=$1", [
      bindings.keyless.id
    ])
    try {
      await assert.rejects(finish(lease, 'dispatch'), { code: 'JF001' })
      assert.equal(
        (await row(owner, 'SELECT state FROM provider_request_attempts WHERE id=$1', [lease.attempt]))
          .state,
        'RESERVED'
      )
    } finally {
      await owner.query("UPDATE search_provider_connections SET evidence_state='VERIFIED' WHERE id=$1", [
        bindings.keyless.id
      ])
    }
    await finish(lease, 'defer')
    assert.equal(await next(), undefined)
    const wake = await next('maintenance')
    assert.equal(await claim(wake, 'maintenance'), null)
    await db.control(reader, profile, run, 'signal')
    assert.equal(await claim(wake, 'maintenance'), null)
    await finish(await claim(await next('maintenance'), 'maintenance'))
    const again = await claim(await next())
    assert.ok(BigInt(again.epoch) > BigInt(lease.epoch))
    await assert.rejects(finish(lease, 'dispatch'), { code: 'JF001' })
    await db.control(reader, profile, run, 'cancel')
    await assert.rejects(finish(again, 'dispatch'), { code: 'JF001' })
    await settle()
    assert.deepEqual(await ledger(), { reserved: 0, confirmed: 0, uncertain: 0 })
    assert.deepEqual(await state(run), { status: 'CANCELLED', count: 1 })
    console.log(
      'TEST-018 atomic submit, replay, legacy denial, duplicate claim, late ACK, yield, wake and cancellation passed'
    )
    const lost = await submit()
    const orphan = await claim(await next())
    await finish(orphan, 'dispatch')
    await expire(orphan.id)
    await assert.rejects(finish(orphan, 'finish', randomBytes(48)), { code: 'JF001' })
    await next()
    assert.equal((await state(lost)).status, 'FAILED')
    assert.equal(
      await db.late(reader, worker, { ...orphan, attempt: randomUUID() }, randomBytes(48)),
      false
    )
    assert.equal(
      await db.late(reader, worker, { ...orphan, fence: randomUUID() }, randomBytes(48)),
      false
    )
    assert.equal(await db.late(reader, worker, orphan, randomBytes(257)), false)
    await Promise.all([settle(), tx((c) => db.late(c, worker, orphan, randomBytes(48)))])
    assert.equal(await db.late(reader, worker, orphan, randomBytes(48)), false)
    assert.deepEqual(await ledger(), { reserved: 0, confirmed: 0, uncertain: 1 })
    const success = await submit()
    const item = await next()
    assert.equal(await db.ack(reader, worker, item, true), true)
    const successor = await next()
    const snapshot = () =>
      row(
        owner,
        'SELECT ticket,inspect_at::text,ticket_until::text FROM execution.queue_actions WHERE intent=$1',
        [successor.id]
      )
    const beforeAck = await snapshot()
    assert.ok(beforeAck.ticket)
    assert.equal(await db.ack(reader, worker, item), false)
    assert.equal(await db.ack(reader, worker, item), false)
    assert.equal(await db.ack(reader, worker, item, true), false)
    assert.equal(await claim(item), null)
    assert.deepEqual(await snapshot(), beforeAck)
    const sub = await claim(successor)
    await finish(sub, 'dispatch')
    const ref = randomBytes(48)
    await finish(sub, 'finish', ref)
    await dueNow(success)
    const poll = await claim(await next())
    assert.equal(poll.native, ref.toString('hex'))
    await finish(poll)
    await finish(await claim(await next()))
    await settle()
    assert.deepEqual(await ledger(), { reserved: 0, confirmed: 1, uncertain: 1 })
    assert.equal((await state(success)).status, 'COMPLETED')
    console.log(
      'TEST-095 and TEST-106 fenced expiry, uncertain charges, late evidence, protected receipt and settlement passed'
    )
    const blocked = randomUUID()
    const balances = async () =>
      (await owner.query('SELECT id,confirmed,uncertain,reserved FROM quota_windows ORDER BY id')).rows
    await owner.query('UPDATE quota_windows SET limit_amount=confirmed+uncertain WHERE id=$1', [
      windowId
    ])
    try {
      const before = await balances()
      await assert.rejects(submit(blocked), { code: 'JF002' })
      assert.equal((await owner.query('SELECT FROM search_runs WHERE id=$1', [blocked])).rowCount, 0)
      assert.deepEqual(await balances(), before)
    } finally {
      await owner.query('UPDATE quota_windows SET limit_amount=1000 WHERE id=$1', [windowId])
    }
    console.log(
      'TEST-018 duplicate stale ACKs preserved successor, revoked evidence denied dispatch and exhausted quota denied fallback'
    )
    const { queueRecovery, settlementBoundaries } = await import('./queue-recovery.mjs')
    const delivery = await queueRecovery({
      ...ctx,
      tx,
      worker,
      profile,
      rev,
      digest,
      success,
      state,
      ledger,
      submit,
      next,
      claim,
      finish,
      settle,
      expire,
      dueNow
    })
    if (!process.argv.includes('--database-only')) {
      const { queueWorker } = await import('./queue-worker.mjs')
      await queueWorker({
        ...ctx,
        delivery,
        profile,
        rev,
        binding,
        submit,
        worker,
        state,
        ledger,
        tx,
        dueNow
      })
    }
    await settlementBoundaries({ ...ctx, profile, binding, submit, ledger, windowId, state, tx })
  } finally {
    await pool.end()
  }
}
