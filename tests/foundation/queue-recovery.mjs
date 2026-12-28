import assert from 'node:assert/strict'
import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { row, denied } from './entities.mjs'
import { eventually } from './queue-fixtures.mjs'
import * as db from '../../backend/src/repositories/dispatch.ts'
import {
  saveSchedule,
  attachWorkbook,
  prepareDelivery,
  recordOutcome
} from '../../backend/src/repositories/delivery.ts'

export async function queueRecovery(ctx) {
  const {
    owner,
    reader,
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
  } = ctx
  await denied(reader, 'UPDATE execution.queue_actions SET outcome=NULL', [], '42501')
  await denied(
    reader,
    'CREATE FUNCTION public.fixture_shadow() RETURNS int LANGUAGE sql AS $$SELECT 0$$',
    [],
    '42501'
  )
  await denied(reader, 'SET ROLE job_repository_owner', [], '42501')
  const grants = await reader.query(`
    SELECT p.proname FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='execution' AND has_function_privilege(current_user,p.oid,'EXECUTE')
    ORDER BY p.proname`)
  assert.deepEqual(
    grants.rows.map((r) => r.proname),
    ['ack', 'claim', 'control', 'due', 'late', 'observe', 'register', 'status', 'submit', 'transition']
  )
  assert.equal(
    (
      await row(
        reader,
        `SELECT count(*)::int n FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace,
    LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) priv
    WHERE n.nspname='execution' AND priv.grantee=0 AND priv.privilege_type='EXECUTE'`
      )
    ).n,
    0
  )
  assert.deepEqual(Object.keys(await db.readStatus(reader)).sort(), [
    'draining',
    'heartbeat',
    'maintenance',
    'now',
    'oldest',
    'orphan',
    'queued',
    'reconciled'
  ])
  await assert.rejects(db.observe(reader, randomUUID(), 'beat'), { code: 'JF001' })
  const due = {
    id: randomUUID(),
    version: 0,
    due: '2026-01-01T10:00:00Z',
    time: '10:00',
    timezone: 'UTC',
    enabled: true
  }
  due.version = await saveSchedule(reader, profile, due)
  const race = await Promise.allSettled(
    [due, undefined].map((occurrence) =>
      tx((c) => db.submitFixture(c, profile, randomUUID(), rev, digest, occurrence))
    )
  )
  const winners = race.filter((r) => r.status === 'fulfilled' && r.value)
  assert.equal(winners.length, 1)
  await db.control(reader, profile, winners[0].value, 'cancel')
  // A lost settlement transaction must leave the reservation and its original lease intact.
  const settlement = await next('maintenance')
  const action = await claim(settlement, 'maintenance')
  const before = await ledger()
  await reader.query('BEGIN')
  try {
    await finish(action)
    assert.equal((await ledger()).reserved, 1)
  } finally {
    await reader.query('ROLLBACK')
  }
  assert.deepEqual(await ledger(), before)
  const results = await Promise.allSettled(
    [1, 2].map(() => tx((c) => db.transition(c, worker, action, 'finish')))
  )
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await ledger()).reserved, 0)
  assert.equal(await submit(randomUUID(), due), null)
  assert.equal(
    (await row(owner, 'SELECT count(*)::int n FROM schedule_occurrences WHERE schedule_id=$1', [due.id]))
      .n,
    1
  )
  const run = await submit()
  const first = await claim(await next())
  const { pid } = await row(reader, 'SELECT pg_backend_pid() pid')
  await owner.query('BEGIN')
  let blocked
  try {
    await owner.query('SELECT FROM search_runs WHERE id=$1 FOR UPDATE', [run])
    blocked = assert.rejects(finish(first, 'dispatch'), { code: 'JF001' })
    await eventually(
      async () =>
        (await row(owner, 'SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting', [pid]))
          .waiting,
      800
    )
    await expire(first.id)
    await owner.query('COMMIT')
  } finally {
    await owner.query('ROLLBACK')
    await blocked
  }
  assert.equal(await next(), undefined)
  for (let gen = 2; gen <= 3; gen++) {
    const ticket = await next()
    assert.equal(ticket.generation, gen)
    assert.ok(ticket.delay > 0)
    assert.equal(await claim(ticket), null)
    await dueNow(run)
    const current = await claim(ticket)
    assert.ok(BigInt(current.epoch) > BigInt(first.epoch))
    await assert.rejects(finish(first, 'beat'), { code: 'JF001' })
    await finish(current, 'retry')
  }
  assert.equal(await next(), undefined)
  assert.equal((await state(run)).status, 'FAILED')
  await settle()
  assert.deepEqual(await ledger(), { confirmed: 1, uncertain: 1, reserved: 0 })
  // Expire after authorization checks, while the transaction waits on the local permit.
  const blockedRun = await submit()
  const held = await claim(await next())
  await owner.query(
    "UPDATE execution.queue_actions SET lease_until=clock_timestamp()+interval '1 second' WHERE intent=$1",
    [held.id]
  )
  await owner.query('BEGIN')
  let pending
  try {
    await owner.query('SELECT FROM quota_permits WHERE attempt_id=$1 FOR UPDATE', [held.attempt])
    pending = assert.rejects(finish(held, 'dispatch'), { code: 'JF001' })
    await eventually(
      async () =>
        (await row(owner, 'SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting', [pid]))
          .waiting,
      800
    )
    await owner.query('SELECT pg_sleep(1.05)')
    await owner.query('COMMIT')
  } finally {
    await owner.query('ROLLBACK')
    await pending
  }
  assert.equal(
    (await row(owner, 'SELECT state FROM provider_request_attempts WHERE id=$1', [held.attempt])).state,
    'RESERVED'
  )
  await db.control(reader, profile, blockedRun, 'cancel')
  await settle()
  const waiting = await submit()
  await finish(await claim(await next()), 'defer')
  await owner.query('UPDATE execution.flow SET wait_until=now() WHERE run=$1', [waiting])
  await next('maintenance')
  assert.equal((await state(waiting)).status, 'FAILED')
  await settle()
  const delayed = await submit()
  const lease = await claim(await next())
  await owner.query('UPDATE quota_permits SET lease_until=now() WHERE attempt_id=$1', [lease.attempt])
  await finish(lease, 'dispatch')
  await assert.rejects(finish(lease, 'finish', randomBytes(257)), { code: '23514' })
  await finish(lease, 'finish', randomBytes(48))
  for (let gen = 1; gen <= 3; gen++) {
    await dueNow(delayed)
    const poll = await next()
    assert.equal(poll.action, 'POLL')
    assert.equal(poll.generation, gen)
    await finish(await claim(poll), 'pending')
  }
  assert.equal((await state(delayed)).status, 'FAILED')
  await settle()
  assert.deepEqual(await ledger(), { confirmed: 2, uncertain: 1, reserved: 0 })
  const bytes = Buffer.from('synthetic-workbook')
  const artifact = {
    profile,
    run: success,
    id: randomUUID(),
    digest: createHash('sha256').update(bytes).digest('hex')
  }
  await attachWorkbook(reader, artifact, bytes)
  await owner.query(
    `UPDATE profiles SET recipient='fixture@example.invalid',confirmed_recipient='fixture@example.invalid',
    recipient_confirmed_at=now() WHERE id=$1`,
    [profile]
  )
  const delivery = randomUUID()
  await prepareDelivery(reader, artifact, delivery)
  await assert.rejects(recordOutcome(reader, profile, delivery, randomUUID(), 'SENDING'), {
    code: '42501'
  })
  const obsolete = await next('delivery')
  assert.equal(await db.ack(reader, worker, obsolete, true), true)
  assert.equal(await claim(obsolete, 'delivery'), null)
  const replacement = await next('delivery')
  assert.equal(replacement.generation, 2)
  assert.equal(replacement.logical, obsolete.logical)
  console.log(
    'TEST-095 rollback, concurrent settlement, permit wait expiry, runtime grants and delivery successor passed'
  )
  console.log(
    'TEST-018 occurrence race, expiry behind lock, bounded retries, wait and poll caps, permit recovery and delivery ownership passed'
  )
  return delivery
}

// Keep these after the worker scenarios so the observation belongs to this reader alone.
export async function settlementBoundaries(ctx) {
  const { reader, owner, project, binding, profile, submit, ledger, windowId, state, tx } = ctx
  const w = await db.register(reader, project, binding)
  async function claim(lane, action) {
    const ticket = (await db.listDue(reader, w, lane)).find((t) => t.action === action)
    assert.ok(ticket)
    return db.claimAction(reader, w, lane, ticket)
  }
  const cancel = (run) => db.control(reader, profile, run, 'cancel')
  const settle = async () => db.transition(reader, w, await claim('maintenance', 'SETTLE'), 'finish')
  const before = await ledger()
  const old = await submit()
  const lost = await claim('search', 'SUBMIT')
  await db.transition(reader, w, lost, 'dispatch')
  await cancel(old)
  // A different attempt holds slot 1 when the first receipt arrives.
  await owner.query('UPDATE quota_permits SET released_at=clock_timestamp() WHERE attempt_id=$1', [
    lost.attempt
  ])
  const current = await submit()
  const late = await db.late(reader, w, lost, randomBytes(48))
  assert.equal(late, true)
  await settle()
  assert.equal((await state(old)).status, 'CANCELLED')
  assert.deepEqual(await ledger(), { ...before, reserved: 1, uncertain: before.uncertain + 1 })
  assert.equal(
    (
      await row(
        owner,
        `SELECT count(*)::int n FROM quota_permits z JOIN execution.flow x
    ON z.attempt_id=x.attempt WHERE x.run=$1 AND z.released_at IS NULL`,
        [current]
      )
    ).n,
    1
  )
  const tickets = await Promise.all([1, 2].map(() => tx((c) => db.listDue(c, w, 'search'))))
  assert.equal(tickets.flat().length, 1)
  const ticket = tickets.flat()[0]
  const lease = await db.claimAction(reader, w, 'search', ticket)
  assert.equal(await db.ack(reader, w, ticket, true), false)
  const args = [profile, current, lease.fence]
  for (const call of [
    "event($1,$2,$3,'PROCESSING')",
    'finish_run($1,$2,$3)',
    "admit($1,$2,$3,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),1,'web',NULL,NULL,1,true)",
    "commit_batch($1,$2,$3,gen_random_uuid(),repeat('0',64),ARRAY[]::text[])",
    "settle($1,$2,$3,gen_random_uuid(),1,gen_random_uuid(),'RELEASED')"
  ])
    await denied(reader, 'SELECT repository.' + call, args, 'JF001')
  await db.transition(reader, w, lease, 'defer')
  const wake = (await db.listDue(reader, w, 'maintenance')).find((t) => t.action === 'WAKE')
  assert.ok(wake.delay > 0)
  const replacement = await db.register(reader, project, binding)
  await cancel(current)
  assert.equal(await db.claimAction(reader, replacement, 'maintenance', wake), null)
  await assert.rejects(db.observe(reader, w, 'beat'), { code: 'JF001' })
  console.log(
    'TEST-018/095 legacy writers fenced, repair race, permit reassignment, cancelled late evidence and delayed wake after restart passed'
  )
  await maintenanceDeadline({ owner, reader, worker: replacement, windowId, ledger })
}

async function maintenanceDeadline({ owner, reader, worker, windowId, ledger }) {
  const ticket = (await db.listDue(reader, worker, 'maintenance')).find((t) => t.action === 'SETTLE')
  const authority = await maintenanceClaimChecks(owner, reader, worker, ticket)
  const lease = await db.claimAction(reader, worker, 'maintenance', ticket)
  const before = await ledger()
  const snapshot = () =>
    row(
      owner,
      `SELECT a.outcome,z.released_at,b.state FROM execution.queue_actions a
    JOIN execution.flow x ON x.run=a.run JOIN quota_debits b ON b.attempt_id=x.attempt
    JOIN quota_permits z ON z.attempt_id=b.attempt_id AND z.window_id=b.window_id WHERE a.intent=$1`,
      [ticket.id]
    )
  const original = await snapshot()
  assert.deepEqual(original, { outcome: null, released_at: null, state: 'RESERVED' })
  const { pid } = await row(reader, 'SELECT pg_backend_pid() pid')
  // Hold the window beyond the operation deadline but within the independent action lease.
  await owner.query(
    `UPDATE maintenance_operations SET deadline=clock_timestamp()+interval '1 second'
    WHERE id=(SELECT maintenance_operation_id FROM dispatch_intents WHERE id=$1)`,
    [ticket.id]
  )
  await owner.query('BEGIN')
  await reader.query('BEGIN')
  let response
  try {
    await owner.query('SELECT FROM quota_windows WHERE id=$1 FOR UPDATE', [windowId])
    response = db.transition(reader, worker, lease, 'finish').then(
      () => 'accepted',
      (error) => error.code
    )
    await eventually(
      async () =>
        (await row(owner, 'SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting', [pid]))
          .waiting,
      800
    )
    await owner.query('SELECT pg_sleep(1.1)')
    const timing = await row(
      owner,
      `SELECT m.deadline<=clock_timestamp() expired,a.lease_until>clock_timestamp() live
      FROM execution.queue_actions a JOIN dispatch_intents d ON d.id=a.intent
      JOIN maintenance_operations m ON m.id=d.maintenance_operation_id WHERE a.intent=$1`,
      [ticket.id]
    )
    assert.deepEqual(timing, { expired: true, live: true })
  } finally {
    await owner.query('ROLLBACK')
    const outcome = await response
    await reader.query('ROLLBACK')
    console.log(
      'TEST-095 settlement after independent maintenance deadline, transaction rolled back:',
      outcome
    )
  }
  assert.deepEqual(await ledger(), before)
  assert.deepEqual(await snapshot(), original)
  assert.equal(
    await response,
    'JF001',
    'expired maintenance operation must reject settlement after lock wait'
  )
  await maintenanceLeaseChecks({
    owner,
    reader,
    worker,
    windowId,
    lease,
    authority,
    ledger,
    before,
    snapshot,
    original
  })
}

// Only the disposable owner can arrange these protected-row races.
async function maintenanceClaimChecks(owner, reader, worker, ticket) {
  const { id, origin } = await row(
    owner,
    `SELECT m.id,m.origin_operation_id AS origin
    FROM dispatch_intents d JOIN maintenance_operations m ON m.id=d.maintenance_operation_id
    WHERE d.id=$1`,
    [ticket.id]
  )
  const claim = () => db.claimAction(reader, worker, 'maintenance', ticket)
  await denied(owner, 'DELETE FROM maintenance_operations WHERE id=$1', [id], '23503')
  await owner.query('UPDATE maintenance_operations SET cap=2 WHERE id=$1', [id])
  await assert.rejects(claim(), { code: 'JF001' })
  await owner.query('UPDATE maintenance_operations SET cap=1,origin_operation_id=NULL WHERE id=$1', [id])
  await assert.rejects(claim(), { code: 'JF001' })
  await owner.query(
    `UPDATE maintenance_operations SET origin_operation_id=$2,
    deadline=clock_timestamp()+interval '1 second' WHERE id=$1`,
    [id, origin]
  )
  await waitOnRow(
    owner,
    reader,
    'SELECT FROM maintenance_operations WHERE id=$1 FOR UPDATE',
    id,
    claim,
    true
  )
  const action = await row(
    owner,
    `SELECT a.fence,a.tries,m.deadline<=clock_timestamp() expired
    FROM execution.queue_actions a JOIN dispatch_intents d ON d.id=a.intent
    JOIN maintenance_operations m ON m.id=d.maintenance_operation_id WHERE a.intent=$1`,
    [ticket.id]
  )
  assert.deepEqual(action, { fence: null, tries: 0, expired: true })
  await owner.query(
    "UPDATE maintenance_operations SET deadline=clock_timestamp()+interval '2 hours' WHERE id=$1",
    [id]
  )
  return { id, origin }
}

// Wait for a real PostgreSQL blocker, then release it on the selected side of the deadline.
async function waitOnRow(owner, reader, lockSql, id, work, expire) {
  const { pid } = await row(reader, 'SELECT pg_backend_pid() pid')
  await owner.query('BEGIN')
  let outcome
  try {
    await owner.query(lockSql, [id])
    outcome = work().then(
      () => 'accepted',
      (error) => error.code
    )
    await eventually(
      async () =>
        (await row(owner, 'SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting', [pid]))
          .waiting,
      800
    )
    if (expire) await owner.query('SELECT pg_sleep(1.1)')
  } finally {
    await owner.query('ROLLBACK')
  }
  assert.equal(await outcome, expire ? 'JF001' : 'accepted')
}

async function maintenanceLeaseChecks(ctx) {
  const { owner, reader, worker, windowId, lease, authority, ledger, before, snapshot, original } = ctx
  const { id, origin } = authority
  const finish = () => db.transition(reader, worker, lease, 'finish')
  const lock = 'SELECT FROM quota_windows WHERE id=$1 FOR UPDATE'
  await owner.query(
    `UPDATE maintenance_operations SET deadline=clock_timestamp()+interval '2 hours',
    lease_until=clock_timestamp()+interval '60 seconds',fence=gen_random_uuid() WHERE id=$1`,
    [id]
  )
  await assert.rejects(finish(), { code: 'JF001' })
  await owner.query(
    `UPDATE maintenance_operations SET fence=$2,origin_operation_id=NULL,category='LLM' WHERE id=$1`,
    [id, lease.fence]
  )
  await assert.rejects(finish(), { code: 'JF001' })
  await owner.query("UPDATE maintenance_operations SET category='SEARCH' WHERE id=$1", [id])
  await assert.rejects(finish(), { code: 'JF001' })
  await owner.query('UPDATE maintenance_operations SET origin_operation_id=$2,cap=2 WHERE id=$1', [
    id,
    origin
  ])
  await assert.rejects(finish(), { code: 'JF001' })
  await owner.query(
    "UPDATE maintenance_operations SET cap=1,lease_until=clock_timestamp()+interval '1 second' WHERE id=$1",
    [id]
  )
  await waitOnRow(owner, reader, lock, windowId, finish, true)
  assert.deepEqual(await ledger(), before)
  assert.deepEqual(await snapshot(), original)
  const expired = await row(
    owner,
    `SELECT m.lease_until<=clock_timestamp() expired,
    m.deadline>clock_timestamp() valid,a.lease_until>clock_timestamp() live FROM maintenance_operations m
    JOIN dispatch_intents d ON d.maintenance_operation_id=m.id
    JOIN execution.queue_actions a ON a.intent=d.id WHERE m.id=$1`,
    [id]
  )
  assert.deepEqual(expired, { expired: true, valid: true, live: true })
  await owner.query(
    "UPDATE maintenance_operations SET lease_until=clock_timestamp()+interval '60 seconds' WHERE id=$1",
    [id]
  )
  await owner.query(
    "UPDATE execution.queue_actions SET lease_until=clock_timestamp()+interval '1 second' WHERE intent=$1",
    [lease.id]
  )
  await waitOnRow(owner, reader, lock, windowId, finish, true)
  assert.deepEqual(await ledger(), before)
  assert.deepEqual(await snapshot(), original)
  await owner.query(
    "UPDATE execution.queue_actions SET lease_until=clock_timestamp()+interval '60 seconds' WHERE intent=$1",
    [lease.id]
  )
  await db.transition(reader, worker, lease, 'beat')
  await waitOnRow(owner, reader, lock, windowId, finish, false)
  await assert.rejects(finish(), { code: 'JF001' })
  const completed = await snapshot()
  assert.equal(completed.outcome, 'DONE')
  assert.equal(completed.state, 'RELEASED')
  assert.ok(completed.released_at)
  assert.deepEqual(await ledger(), { ...before, reserved: before.reserved - 1 })
  console.log(
    'TEST-095 maintenance claim, authorization, fence, independent lease expiries and valid settlement after contention passed'
  )
}
