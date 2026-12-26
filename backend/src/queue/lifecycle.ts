import { Worker } from 'bullmq'
import { databasePool } from '../db/pool.ts'
import { transaction } from '../db/transaction.ts'
import { register, observe } from '../repositories/dispatch.ts'
import { producer, queues, verifyService, workerOptions } from './connections.ts'
import { lanes, concurrency, type FixtureConfig } from './contracts.ts'
import { dispatcher } from './dispatcher.ts'
import { processor, type Observer } from './processors.ts'

// Partition before first checkout. Control and maintenance never wait for bulk checkout.
function partition(url: string, max: number) {
  const pool = databasePool(url)
  pool.options.max = max
  return pool
}
export async function startWorker(cfg: FixtureConfig, inspect?: Observer) {
  const control = partition(cfg.database, 1),
    bulk = partition(cfg.database, 2),
    maintenance = partition(cfg.database, 1)
  const pools = [control, bulk, maintenance]
  const redis = producer(cfg)
  const abort = new AbortController()
  const workers: Worker[] = []
  let routes: ReturnType<typeof queues> | undefined
  let run: ReturnType<typeof dispatcher> | undefined
  let draining = false
  let soon: NodeJS.Timeout | undefined
  const verify = () => verifyService(redis, cfg)
  const worker = await transaction(control, (c) => register(c, cfg.namespace, cfg.binding)).catch(
    async () => {
      await Promise.allSettled(pools.map((p) => p.end()))
      throw Error('Worker enrollment failed')
    }
  )
  const notify = (mode: 'beat' | 'drain') => transaction(control, (c) => observe(c, worker, mode))
  function requestSweep() {
    if (draining || soon) return
    soon = setTimeout(() => {
      soon = undefined
      void sweep()
    }, 150)
  }
  let busy: Promise<void> | undefined
  function sweep() {
    if (draining) return Promise.resolve()
    return (busy ??= reconcile()
      .catch(() => console.warn('Queue recovery pending'))
      .finally(() => {
        busy = undefined
      }))
  }
  async function reconcile() {
    await verify()
    if (draining) return
    if (!routes) {
      routes = queues(redis, cfg.namespace)
      run = dispatcher(control, bulk, maintenance, worker, routes, verify)
      for (const lane of lanes) {
        const handler = processor(
          lane,
          lane === 'maintenance' ? maintenance : bulk,
          control,
          worker,
          cfg.key,
          verify,
          abort.signal,
          inspect
        )
        const consumer = new Worker(
          lane,
          async (job) => {
            if (draining) return
            try {
              await handler(job)
            } catch {
              throw Error('Queue work interrupted')
            }
          },
          { ...workerOptions(cfg), concurrency: concurrency[lane] }
        )
        consumer.on('error', () => console.warn('Consumer unavailable'))
        consumer.on('completed', requestSweep)
        workers.push(consumer)
      }
    }
    await run!()
  }
  redis.on('ready', requestSweep)
  // Timeouts and thrown errors never include URLs or raw job data.
  let beating = false
  const beatTimer = setInterval(() => {
    if (beating) return
    beating = true
    void notify('beat')
      .catch(() => console.warn('Worker heartbeat lost'))
      .finally(() => {
        beating = false
      })
  }, 10000)
  const sweepTimer = setInterval(() => void sweep(), 30000)
  let closing: Promise<void> | undefined
  async function drain() {
    draining = true
    clearInterval(sweepTimer)
    clearTimeout(soon)
    const deadline = setTimeout(() => {
      abort.abort()
      for (const worker of workers) worker.cancelAllJobs()
    }, 15000)
    try {
      await notify('drain').catch(() => undefined)
      await Promise.allSettled(workers.map((worker) => worker.pause(true)))
      await busy
      await Promise.allSettled(workers.map((worker) => worker.close()))
    } finally {
      clearTimeout(deadline)
      clearInterval(beatTimer)
      abort.abort()
      await Promise.allSettled(Array.from(routes?.values() ?? [], (q) => q.close()))
      redis.disconnect()
      await Promise.allSettled(pools.map((pool) => pool.end()))
      cfg.key.fill(0)
    }
  }
  await redis.connect().catch(() => undefined)
  await sweep()
  return { sweep, close: () => (closing ??= drain()), worker }
}
