import assert from 'node:assert/strict'
import { Queue } from 'bullmq'
import { randomUUID } from 'node:crypto'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { verifyService } from '../../backend/src/queue/connections.ts'
import { fixtureConfig, identity } from '../../backend/src/queue/contracts.ts'
import { startWorker } from '../../backend/src/queue/lifecycle.ts'
import { control, observe, readStatus } from '../../backend/src/repositories/dispatch.ts'
import { fixture, loseQueue, eventually } from './queue-fixtures.mjs'
import { row } from './entities.mjs'

export async function queueWorker(ctx) {
  const { project, binding, reader, owner, submit, state, ledger, worker } = ctx
  ctx.compose('stop', '-t', '2', 'redis')
  let run
  try {
    run = await submit()
    assert.equal((await state(run)).status, 'PENDING')
  } finally {
    ctx.compose('up', '-d', '--wait', '--pull', 'never', '--no-deps', 'redis')
  }
  const { cache, env } = await fixture(ctx)
  let running
  const seen = []
  const inspect = async (event, action, value) => {
    if (value) seen.push({ event, action, value })
  }
  const start = () => startWorker(fixtureConfig(env), inspect)
  try {
    await assert.rejects(
      verifyService(cache, { ...fixtureConfig(env), binding: randomUUID() }),
      /Fixture binding required/
    )
    assert.equal((await state(run)).status, 'PENDING')
    const bulk = new Queue('search', { prefix: project, connection: cache })
    const held = []
    try {
      // Only delayed, inert tickets in this project's private queue.
      for (let n = 0; n < 64; n++) {
        held.push(await bulk.add('v1-SUBMIT', { id: randomUUID(), generation: 1 }, { delay: 120000 }))
      }
      running = await start()
      await eventually(async () => !!(await readStatus(reader)).maintenance)
      await eventually(
        async () =>
          (await row(owner, 'SELECT status FROM email_deliveries WHERE id=$1', [ctx.delivery]))
            .status === 'ACCEPTED'
      )
      assert.equal((await state(run)).status, 'PENDING')
      assert.equal(seen.length, 0)
      console.log('TEST-018 maintenance and delivery advanced during search backpressure at depth 64')
    } finally {
      await Promise.all(held.map((job) => job.remove()))
      await bulk.close()
    }
    await running.sweep()
    await running.sweep()
    await assert.rejects(observe(reader, worker, 'beat'), { code: 'JF001' })
    const hasReceipt = async () =>
      (await row(owner, 'SELECT receipt IS NOT NULL AS ok FROM execution.flow WHERE run=$1', [run])).ok
    await eventually(hasReceipt)
    await eventually(
      async () =>
        (await row(owner, 'SELECT status FROM email_deliveries WHERE id=$1', [ctx.delivery])).status ===
        'ACCEPTED'
    )
    await eventually(async () => !!(await readStatus(reader)).maintenance)
    await running.close()
    running = undefined
    await loseQueue(cache, project, binding)
    // The new incarnation must inspect missing ACKed jobs without changing SQL time.
    running = await start()
    await eventually(async () => (await state(run)).status === 'COMPLETED')
    await eventually(async () => (await ledger()).reserved === 0)
    assert.deepEqual(
      seen.map((s) => s.event),
      ['submitted', 'recovered', 'recovered']
    )
    assert.equal(new Set(seen.map((s) => s.value)).size, 1)
    assert.equal(
      (
        await row(
          owner,
          'SELECT count(*)::int n FROM search_page_checkpoints WHERE run_id=$1 AND completed',
          [run]
        )
      ).n,
      1
    )
    // The DB must reject re-delivery even when Redis has dropped the completed record.
    const replayQueue = new Queue('search', { prefix: project, connection: cache })
    try {
      const last = await row(
        owner,
        `SELECT d.id,d.generation,d.logical_job_id FROM dispatch_intents d
        JOIN execution.queue_actions a ON a.intent=d.id WHERE a.run=$1 AND a.action='FETCH' AND a.outcome='DONE'`,
        [run]
      )
      const jobId = identity(last.logical_job_id, last.generation)
      const previous = await replayQueue.getJob(jobId)
      assert.equal(await previous.getState(), 'completed')
      await previous.remove()
      const data = { id: last.id, generation: last.generation }
      await replayQueue.add('v1-FETCH', data, { jobId, removeOnComplete: true })
      await eventually(async () => !(await replayQueue.getJob(jobId)))
      const replay = await replayQueue.add('v1-FETCH', data, { jobId })
      await eventually(async () => (await replay.getState()) === 'completed')
      assert.equal(seen.length, 3)
      assert.equal(
        (
          await row(
            owner,
            'SELECT count(*)::int n FROM search_page_checkpoints WHERE run_id=$1 AND completed',
            [run]
          )
        ).n,
        1
      )
    } finally {
      await replayQueue.close()
    }
    assert.ok((await cache.info('clients')).includes('connected_clients:'))
    console.log(
      'TEST-106 Redis namespace loss, worker restart, one handoff and protected reference recovery passed'
    )
    await running.close()
    running = undefined
    const interrupted = await submit()
    const initial = await ledger()
    const crash = fork('tests/foundation/queue-fixtures.mjs', ['--interrupt-submit'], {
      env,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc']
    })
    const stopped = once(crash, 'exit')
    let submitted = false
    crash.on('message', (event) => {
      if (event === 'submitted') submitted = true
    })
    try {
      await eventually(() => submitted)
    } finally {
      if (crash.exitCode === null) crash.kill('SIGKILL')
      await stopped
    }
    await loseQueue(cache, project, binding)
    assert.equal(
      (
        await owner.query(
          `UPDATE execution.queue_actions SET lease_until=clock_timestamp(),inspect_at=clock_timestamp()
      WHERE run=$1 AND action='SUBMIT' AND outcome IS NULL AND dispatch_fence IS NOT NULL`,
          [interrupted]
        )
      ).rowCount,
      1
    )
    running = await start()
    await eventually(async () => (await state(interrupted)).status === 'FAILED')
    await running.sweep()
    await eventually(async () => (await ledger()).reserved === 0)
    assert.equal((await ledger()).uncertain, initial.uncertain + 1)
    assert.equal(
      (
        await row(
          owner,
          'SELECT orphan AND receipt IS NULL AS isolated FROM execution.flow WHERE run=$1',
          [interrupted]
        )
      ).isolated,
      true
    )
    assert.equal(seen.filter((s) => s.event === 'submitted').length, 1)
    await running.close()
    running = undefined
    console.log('TEST-106 killed after handoff, retained uncertainty and no second submission')
    // Swap a valid encrypted reference across attempts, then corrupt an authentication tag.
    for (const corrupt of [false, true]) {
      const target = await submit()
      running = await start()
      await eventually(
        async () =>
          (
            await row(owner, 'SELECT receipt IS NOT NULL AS ok FROM execution.flow WHERE run=$1', [
              target
            ])
          ).ok
      )
      await running.close()
      running = undefined
      const altered = await owner.query(
        `UPDATE provider_request_attempts a SET native_ref_protected=CASE WHEN $3
        THEN set_byte(a.native_ref_protected,octet_length(a.native_ref_protected)-1,
          get_byte(a.native_ref_protected,octet_length(a.native_ref_protected)-1) # 1)
        ELSE (SELECT b.native_ref_protected FROM provider_request_attempts b JOIN execution.flow f ON f.attempt=b.id WHERE f.run=$1) END
        WHERE a.id=(SELECT attempt FROM execution.flow WHERE run=$2)`,
        [run, target, corrupt]
      )
      assert.equal(altered.rowCount, 1)
      await loseQueue(cache, project, binding)
      await ctx.dueNow(target)
      running = await start()
      await eventually(async () => (await state(target)).status === 'FAILED')
      await eventually(async () => (await ledger()).reserved === 0)
      assert.equal(
        (await row(owner, 'SELECT orphan FROM execution.flow WHERE run=$1', [target])).orphan,
        true
      )
      assert.equal(
        (
          await owner.query('SELECT FROM search_page_checkpoints WHERE run_id=$1 AND completed', [
            target
          ])
        ).rowCount,
        0
      )
      await running.close()
      running = undefined
    }
    assert.equal(seen.filter((s) => s.event === 'recovered').length, 2)
    console.log(
      'TEST-106 Redis binding rejection, duplicate FETCH after removal, cross-attempt substitution and invalid tag quarantine passed'
    )
    const child = fork('backend/src/worker.ts', [], { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
    let logs = ''
    child.stdout.on('data', (part) => {
      logs = (logs + part).slice(-2048)
    })
    child.stderr.on('data', (part) => {
      logs = (logs + part).slice(-2048)
    })
    const exited = once(child, 'exit')
    try {
      await eventually(() => logs.includes('Fixture worker initialized'))
      const startTime = performance.now()
      child.disconnect()
      const [code] = await exited
      assert.equal(code, 0)
      assert.ok(performance.now() - startTime < 20000)
      assert.ok(
        ![env.JF_FIXTURE_KEY, env.DATABASE_URL, binding, seen[0].value].some((value) =>
          logs.includes(value)
        )
      )
      assert.equal((await readStatus(reader)).draining, true)
      console.log(
        'TEST-018 separate process, independent heartbeat, bounded shutdown and redaction passed'
      )
    } finally {
      if (child.exitCode === null) child.kill()
    }
    await coldBoundaries(ctx, cache, env)
  } finally {
    await running?.close()
    cache.disconnect()
  }
}

// One durable run across distinct process exits. Count actual handoffs independently of ACKs.
async function coldBoundaries(ctx, cache, env) {
  const { project, binding, owner, submit, state, ledger, compose } = ctx
  const { Worker } = await import('bullmq')
  const { workerOptions } = await import('../../backend/src/queue/connections.ts')
  let handoffs = 0
  async function interrupt(step) {
    const child = fork('tests/foundation/queue-fixtures.mjs', ['--boundary', step], {
      env,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc']
    })
    let output = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        output += chunk
      })
    const stopped = once(child, 'close')
    let reached = false
    child.on('message', (msg) => {
      if (msg === 'handoff') handoffs++
      if (msg === 'barrier') reached = true
    })
    try {
      await eventually(() => reached, 20000)
    } finally {
      if (child.exitCode === null) child.kill('SIGKILL')
      const [code, signal] = await stopped
      assert.ok(signal === 'SIGKILL' || (process.platform === 'win32' && code !== null && code !== 0))
      for (const secret of [binding, env.JF_FIXTURE_KEY, env.DATABASE_URL, env.REDIS_URL])
        assert.ok(!output.includes(secret))
    }
  }
  await loseQueue(cache, project, binding)
  const run = await submit()
  assert.equal((await state(run)).status, 'PENDING')
  const queue = new Queue('search', { prefix: project, connection: cache })
  const jobId = identity(run, 1)
  const firstIntent = () =>
    row(owner, `SELECT state FROM dispatch_intents WHERE logical_job_id=$1 AND generation=1`, [run])
  try {
    await interrupt('before-add')
    assert.ok(!(await queue.getJob(jobId)))
    await interrupt('before-ack')
    assert.equal((await firstIntent()).state, 'PENDING')
    assert.ok(await queue.getJob(jobId))
    await interrupt('before-claim')
    assert.equal((await firstIntent()).state, 'ACKNOWLEDGED')
    assert.equal((await state(run)).status, 'PENDING')
    // A prior transport consumer completed without committing the business action.
    const inert = new Worker('search', async () => undefined, workerOptions(fixtureConfig(env)))
    inert.on('error', () => {})
    try {
      await eventually(async () => (await (await queue.getJob(jobId)).getState()) === 'completed')
    } finally {
      await inert.close()
    }
    console.log('TEST-018 pre-add, pre-ACK and pre-claim exits preserved the intent')
    await interrupt('claimed')
    assert.equal((await firstIntent()).state, 'CANCELLED')
    assert.equal(handoffs, 0)
    assert.equal(
      (
        await owner.query(
          `UPDATE execution.queue_actions SET lease_until=clock_timestamp(),inspect_at=clock_timestamp()
      WHERE run=$1 AND action='SUBMIT' AND outcome IS NULL AND fence IS NOT NULL AND dispatch_fence IS NULL`,
          [run]
        )
      ).rowCount,
      1
    )
    await interrupt('stored')
    assert.equal(handoffs, 1)
    assert.equal(
      (await row(owner, 'SELECT receipt IS NOT NULL AS ok FROM execution.flow WHERE run=$1', [run])).ok,
      true
    )
  } finally {
    await queue.close()
  }
  await loseQueue(cache, project, binding)
  assert.equal(await cache.unlink(project + '-binding'), 1)
  assert.equal(await cache.dbsize(), 0)
  cache.disconnect()
  compose('stop', '-t', '2', 'redis')
  compose('up', '-d', '--wait', '--pull', 'never', '--no-deps', '--force-recreate', 'redis')
  const replacement = await fixture(ctx)
  try {
    const running = await startWorker(fixtureConfig(env), async (event) => {
      if (event === 'submitted') handoffs++
    })
    try {
      await eventually(async () => (await state(run)).status === 'COMPLETED')
      await eventually(async () => (await ledger()).reserved === 0)
      assert.equal(handoffs, 1)
      assert.equal(
        (
          await row(
            owner,
            'SELECT count(*)::int n FROM search_page_checkpoints WHERE run_id=$1 AND completed',
            [run]
          )
        ).n,
        1
      )
      const marker = project + '-binding'
      await replacement.cache.set(marker, randomUUID())
      try {
        const blocked = await submit()
        await running.sweep()
        assert.equal((await state(blocked)).status, 'PENDING')
        assert.equal((await ledger()).reserved, 1)
        assert.equal(handoffs, 1)
        assert.equal(
          (
            await row(
              owner,
              `SELECT count(*)::int n FROM execution.queue_actions
           WHERE run=$1 AND action='SUBMIT' AND fence IS NULL AND ticket IS NULL`,
              [blocked]
            )
          ).n,
          1
        )
        await control(ctx.reader, ctx.profile, blocked, 'cancel')
      } finally {
        await replacement.cache.set(marker, binding)
      }
      await running.sweep()
      await eventually(async () => (await ledger()).reserved === 0)
      assert.equal(handoffs, 1)
      console.log(
        'TEST-018 mismatched active Redis marker denied work, restored cleanup passed, killed children redacted'
      )
    } finally {
      await running.close()
    }
  } finally {
    replacement.cache.disconnect()
  }
  console.log(
    'TEST-018/106 killed before add, ACK, claim, dispatch and after checkpoint, retained final job, empty Redis replacement and one handoff passed'
  )
}
