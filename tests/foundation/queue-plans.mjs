import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import { monitorEventLoopDelay, performance } from 'node:perf_hooks'
import { setTimeout as sleep } from 'node:timers/promises'
import { Redis } from 'ioredis'
import { fixtureConfig } from '../../backend/src/queue/contracts.ts'
import { startWorker } from '../../backend/src/queue/lifecycle.ts'
import { submitFixture, readStatus } from '../../backend/src/repositories/dispatch.ts'
import { operator } from './queue-status.mjs'
import { eventually } from './queue-fixtures.mjs'

function monitor() {
  const delay = monitorEventLoopDelay({ resolution: 10 })
  delay.enable()
  let cpu = process.cpuUsage(),
    start = performance.now(),
    elu = performance.eventLoopUtilization()
  return () => {
    const elapsed = performance.now() - start,
      used = process.cpuUsage(cpu),
      mem = process.memoryUsage()
    const data = {
      elapsed: Math.round(elapsed),
      cpuMs: Math.round((used.user + used.system) / 1000),
      utilization: performance.eventLoopUtilization(elu).utilization,
      rss: mem.rss,
      heap: mem.heapUsed,
      loop: [50, 95, 99].map((p) => delay.percentile(p) / 1e6),
      samples: delay.count
    }
    delay.reset()
    cpu = process.cpuUsage()
    start = performance.now()
    elu = performance.eventLoopUtilization()
    return data
  }
}
if (process.argv[2] === '--measure-worker' && process.send) {
  const sample = monitor()
  const worker = await startWorker(fixtureConfig(process.env))
  process.once('disconnect', () => void worker.close())
  process.on('message', async (event) => {
    if (event === 'sample') process.send(sample())
    if (event === 'sweep') await worker.sweep()
  })
  process.send('ready')
}
function stats(values) {
  const ordered = values.toSorted((a, b) => a - b)
  return [0.5, 0.95, 0.99].map((p) => Number(ordered[Math.ceil(ordered.length * p) - 1].toFixed(3)))
}
async function exercise(api, worker, ctx, cache) {
  const loop = monitor()
  async function sample() {
    const reply = once(worker, 'message', { signal: AbortSignal.timeout(5000) })
    worker.send('sample')
    const [metrics] = await reply
    return { api: loop(), worker: metrics }
  }
  const info = async () => {
    const raw = await cache.info()
    const metric = (k) => Number(raw.match(new RegExp(k + ':(\\d+)'))[1])
    return {
      connections: metric('connected_clients'),
      bytes: metric('used_memory'),
      commands: metric('total_commands_processed')
    }
  }
  const baseline = await info()
  console.log('Idle start', JSON.stringify(await sample()))
  const started = performance.now()
  for (let minute = 1; minute <= 30; minute++) {
    await sleep(60000)
    if (minute % 5 === 0) console.log('Idle minutes', minute, await info())
  }
  console.log(
    'Idle baseline',
    JSON.stringify(baseline),
    'end',
    JSON.stringify(await info()),
    'metrics',
    JSON.stringify(await sample())
  )
  assert.ok(performance.now() - started >= 1800000)
  const times = [],
    wait = [],
    query = [],
    lag = []
  const pool = api.clients.pool
  for (let i = 0; i < 100; i++) {
    const before = performance.now()
    const client = await pool.connect()
    const acquired = performance.now()
    try {
      await readStatus(client)
    } finally {
      client.release()
    }
    wait.push(acquired - before)
    query.push(performance.now() - acquired)
  }
  const plan = await ctx.owner.query(
    `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT d.available_at FROM execution.queue_actions a JOIN dispatch_intents d ON d.id=a.intent WHERE a.outcome IS NULL AND a.fence IS NULL AND a.action<>'PULSE' ORDER BY d.available_at,d.id LIMIT 1001`
  )
  const root = plan.rows[0]['QUERY PLAN'][0].Plan
  const nodes = (node) => [node['Index Name'] ?? node['Node Type'], ...(node.Plans ?? []).flatMap(nodes)]
  console.log(
    'Status DB',
    JSON.stringify({
      n: 100,
      wait: stats(wait),
      query: stats(query),
      plan: nodes(root),
      hits: root['Shared Hit Blocks'],
      reads: root['Shared Read Blocks']
    })
  )
  const launch = performance.now()
  const poll = async () => {
    const t = performance.now()
    const data = await api.status()
    times.push(performance.now() - t)
    assert.equal(data.worker, 'ready')
    assert.equal(data.maintenance, 'ready')
    if (data.oldestDueLagMs !== null) lag.push(data.oldestDueLagMs)
  }
  const dispatchLag = []
  const scan = async () => {
    for (let i = 0; i < 3; i++) {
      const run = await submitFixture(ctx.reader, ctx.profile, randomUUID(), ctx.rev, 'd'.repeat(64))
      worker.send('sweep')
      await eventually(
        async () =>
          (await ctx.owner.query(`SELECT FROM search_runs WHERE id=$1 AND status='COMPLETED'`, [run]))
            .rowCount === 1,
        45000
      )
      await eventually(
        async () =>
          (
            await ctx.owner.query(
              'SELECT FROM execution.queue_actions WHERE run=$1 AND outcome IS NULL',
              [run]
            )
          ).rowCount === 0,
        45000
      )
      // inspect_at retains the last 60s lease expiry on completed actions.
      const { rows } = await ctx.owner.query(
        `SELECT greatest(0,extract(epoch FROM
        (a.inspect_at-interval '60 seconds'-d.available_at))*1000)::float8 AS lag
        FROM execution.queue_actions a JOIN dispatch_intents d ON a.intent=d.id
        WHERE a.run=$1 AND a.outcome='DONE'`,
        [run]
      )
      assert.ok(rows.length >= 3)
      dispatchLag.push(...rows.map((r) => r.lag))
    }
  }
  await Promise.all([
    scan(),
    (async () => {
      for (let i = 0; i < 6; i++) {
        await Promise.all(Array.from({ length: 5 }, poll))
        await sleep(10000)
      }
    })()
  ])
  const elapsed = performance.now() - launch
  console.log(
    'Authenticated load',
    JSON.stringify({
      elapsed,
      n: times.length,
      latency: stats(times),
      actionCount: dispatchLag.length,
      dispatchLag: stats(dispatchLag),
      sampledLag: lag.length ? stats(lag) : null,
      redis: await info(),
      ...(await sample())
    })
  )
}
export async function queuePlans(context) {
  const config = (
    await context.owner.query(
      'SELECT binding,profile,(SELECT revision::text FROM website_registry_state) AS rev FROM execution.fixture WHERE namespace=$1',
      [context.project]
    )
  ).rows[0]
  const ctx = { ...context, ...config }
  const env = {
    ...ctx.base,
    JF_QUEUE_NAMESPACE: ctx.project,
    JF_QUEUE_BINDING: ctx.binding,
    JF_FIXTURE_KEY: randomBytes(32).toString('hex'),
    DATABASE_URL: ctx.runtimeUrl,
    REDIS_URL: ctx.redis
  }
  fixtureConfig(env)
  let api = await operator(ctx)
  const cache = new Redis(ctx.redis, { maxRetriesPerRequest: 0, retryStrategy: () => null })
  cache.on('error', () => {})
  let child, exited
  try {
    assert.equal(await cache.get(ctx.project + '-binding'), ctx.binding)
    const first = api.session
    const run = await submitFixture(ctx.reader, ctx.profile, randomUUID(), ctx.rev, 'd'.repeat(64))
    assert.ok((await api.status()).queuedCount > 0)
    const start = performance.now()
    child = fork('tests/foundation/queue-plans.mjs', ['--measure-worker'], {
      env,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc']
    })
    exited = once(child, 'exit')
    const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(15000) })
    assert.equal(ready, 'ready')
    await eventually(async () => (await api.status()).maintenance === 'ready')
    const catchUp = performance.now() - start
    await api.close()
    api = await operator(ctx)
    assert.equal((await api.call('system/status', { Cookie: first })).status, 401)
    assert.equal((await api.status()).worker, 'ready')
    await ctx.owner.query(
      "UPDATE execution.observation SET maintenance=clock_timestamp()-interval '70 seconds'"
    )
    const stale = await api.status()
    assert.equal(stale.worker, 'ready')
    assert.equal(stale.maintenance, 'stale')
    assert.ok(stale.reasons.includes('MAINTENANCE'))
    child.send('sweep')
    await eventually(async () => (await api.status()).maintenance === 'ready')
    await eventually(
      async () =>
        (await ctx.owner.query("SELECT FROM search_runs WHERE id=$1 AND status='COMPLETED'", [run]))
          .rowCount === 1,
      45000
    )
    console.log(
      'TEST-019 restarted API with active worker, stale maintenance, recovery, catchup ms',
      Math.round(catchUp)
    )
    if (process.argv.includes('--queue-sample')) await exercise(api, child, ctx, cache)
  } finally {
    cache.disconnect()
    if (child?.connected) child.disconnect()
    await api.close()
    if (exited) assert.equal((await exited)[0], 0)
  }
}
