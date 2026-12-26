import { randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { Redis } from 'ioredis'
import assert from 'node:assert/strict'

export async function eventually(check, limit = 15000) {
  const until = performance.now() + limit
  do {
    if (await check()) return
    await sleep(100)
  } while (performance.now() < until)
  assert.fail('Fixture did not reach its checkpoint')
}
export async function fixture(ctx) {
  const { project, redis, runtimeUrl, base, binding, owner } = ctx
  assert.match(project, /^jfcheck[0-9a-f]{16}$/)
  assert.equal(redis, 'redis://127.0.0.1:6380')
  const env = {
    ...base,
    JF_QUEUE_NAMESPACE: project,
    JF_QUEUE_BINDING: binding,
    JF_FIXTURE_KEY: randomBytes(32).toString('hex'),
    DATABASE_URL: runtimeUrl,
    REDIS_URL: redis
  }
  assert.equal(
    (
      await owner.query(
        "SELECT FROM execution.fixture WHERE namespace=$1 AND binding=$2 AND current_database()='job_finder_test'",
        [project, binding]
      )
    ).rowCount,
    1
  )
  const cache = new Redis(redis, {
    lazyConnect: true,
    connectTimeout: 2000,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null
  })
  cache.on('error', () => {})
  await cache.connect()
  try {
    assert.equal(await cache.set(project + '-binding', binding, 'NX'), 'OK')
    return { env, cache }
  } catch (error) {
    cache.disconnect()
    throw error
  }
}

export async function loseQueue(cache, namespace, binding) {
  // Delete only this random disposable project's BullMQ keys while the worker is stopped.
  assert.match(namespace, /^jfcheck[0-9a-f]{16}$/)
  assert.equal(await cache.get(namespace + '-binding'), binding)
  let cursor = '0'
  const keys = new Set()
  do {
    const [next, found] = await cache.scan(cursor, 'MATCH', namespace + ':*', 'COUNT', 100)
    for (const key of found) {
      assert.ok(key.startsWith(namespace + ':'))
      keys.add(key)
    }
    assert.ok(keys.size < 1000)
    cursor = next
  } while (cursor !== '0')
  assert.ok(keys.size > 0)
  await cache.unlink(...keys)
}

// Disposable child used only to interrupt a synthetic handoff before its checkpoint.
if (process.argv[2] === '--interrupt-submit' && process.send) {
  const { fixtureConfig } = await import('../../backend/src/queue/contracts.ts')
  const { startWorker } = await import('../../backend/src/queue/lifecycle.ts')
  setTimeout(() => process.exit(2), 20000)
  process.once('disconnect', () => process.exit(2))
  await startWorker(fixtureConfig(process.env), async (event) => {
    if (event === 'submitted') {
      process.send('submitted')
      await new Promise((resolve) => process.once('disconnect', resolve))
    }
  })
}

// Executed only by a fork of this test module. No customer data or job arguments via IPC.
if (process.argv[2] === '--boundary' && process.send) {
  const { fixtureConfig } = await import('../../backend/src/queue/contracts.ts')
  const { startWorker } = await import('../../backend/src/queue/lifecycle.ts')
  const { producer, verifyService, queues } = await import('../../backend/src/queue/connections.ts')
  const { laneDispatcher } = await import('../../backend/src/queue/recovery.ts')
  const { databasePool } = await import('../../backend/src/db/pool.ts')
  const { register } = await import('../../backend/src/repositories/dispatch.ts')
  const cfg = fixtureConfig(process.env)
  const step = process.argv[3]
  setTimeout(() => process.exit(2), 30000)
  process.once('disconnect', () => process.exit(2))
  const stopHere = async () => {
    process.send('barrier')
    await new Promise((resolve) => process.once('disconnect', resolve))
  }
  if (step === 'claimed' || step === 'stored') {
    const running = await startWorker(cfg, async (event, action) => {
      if (action === 'SUBMIT' && event === 'submitted') process.send('handoff')
      if (action === 'SUBMIT' && event === step) await stopHere()
    })
    const sweep = setInterval(() => void running.sweep(), 500)
    sweep.unref()
  } else {
    const db = databasePool(cfg.database)
    const redis = producer(cfg)
    await redis.connect()
    await verifyService(redis, cfg)
    const worker = await register(db, cfg.namespace, cfg.binding)
    const queue = queues(redis, cfg.namespace).get('search')
    const add = queue.add.bind(queue)
    // Pause at the producer boundary, with no SQL transaction open.
    queue.add = async (...args) => {
      if (step === 'before-add') await stopHere()
      const result = await add(...args)
      if (step === 'before-ack') await stopHere()
      return result
    }
    await laneDispatcher(db, worker, 'search', queue)()
    assert.equal(step, 'before-claim')
    await stopHere()
  }
}
