import { Redis } from 'ioredis'
import { Queue } from 'bullmq'
import { lanes, type Lane, type FixtureConfig } from './contracts.ts'
const retryStrategy = (n: number) => Math.min(5000, 250 * 2 ** Math.min(n, 5))
export function producer(config: FixtureConfig) {
  const redis = new Redis(config.redis, {
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: 2000,
    commandTimeout: 2000,
    maxRetriesPerRequest: 1,
    retryStrategy
  })
  redis.on('error', () => console.warn('Queue connection unavailable'))
  return redis
}
export async function verifyService(redis: Redis, cfg: FixtureConfig) {
  const policy = await redis.config('GET', 'maxmemory-policy')
  if (
    redis.status !== 'ready' ||
    (await redis.get(cfg.namespace + '-binding')) !== cfg.binding ||
    !Array.isArray(policy) ||
    policy[1] !== 'noeviction'
  )
    throw Error('Fixture binding required')
}
export function queues(redis: Redis, prefix: string) {
  const map = new Map<Lane, Queue>()
  for (const lane of lanes) {
    const q = new Queue(lane, {
      prefix,
      connection: redis,
      streams: { events: { maxLen: 200 } },
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: { age: 3600, count: 100 },
        removeOnFail: { age: 3600, count: 100 }
      }
    })
    q.on('error', () => console.warn('Queue unavailable'))
    map.set(lane, q)
  }
  return map
}
export const workerOptions = (cfg: FixtureConfig) => ({
  prefix: cfg.namespace,
  connection: {
    host: '127.0.0.1',
    port: 6380,
    maxRetriesPerRequest: null,
    connectTimeout: 2000,
    retryStrategy
  },
  maxStalledCount: 1,
  stalledInterval: 30000,
  lockDuration: 30000
})
