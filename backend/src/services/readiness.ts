import { Pool } from 'pg'
import { Redis } from 'ioredis'

export function dependencies(database: string, redis: string) {
  const pool = new Pool({
    connectionString: database,
    max: 4,
    connectionTimeoutMillis: 2000,
    statement_timeout: 2000,
    query_timeout: 2200,
    idleTimeoutMillis: 10000
  })
  // Idle errors reach the pool, but a socket can also fail during checkout or release.
  const broken = new WeakSet()
  pool.on('connect', (client) =>
    client.on('error', () => {
      broken.add(client)
    })
  )
  pool.on('error', () => console.warn('Database connection lost'))
  const cache = new Redis(redis, {
    lazyConnect: true,
    enableOfflineQueue: false,
    retryStrategy: () => null,
    connectTimeout: 2000,
    commandTimeout: 2000,
    maxRetriesPerRequest: 0
  })
  cache.on('error', () => console.warn('Cache unavailable'))
  async function probe(signal: AbortSignal) {
    const client = await pool.connect()
    if (signal.aborted) {
      client.release(true)
      return false
    }
    const drop = () => client.release(true)
    signal.addEventListener('abort', drop, { once: true })
    try {
      await client.query('SELECT 1')
    } finally {
      signal.removeEventListener('abort', drop)
      if (!signal.aborted) client.release(broken.has(client))
    }
    signal.throwIfAborted()
    if (cache.status !== 'ready') await cache.connect()
    signal.throwIfAborted()
    return (await cache.ping()) === 'PONG'
  }
  return {
    ready: singleProbe(probe, () => cache.disconnect()),
    close: async () => {
      cache.disconnect()
      await pool.end()
    }
  }
}

export function singleProbe(probe: (signal: AbortSignal) => Promise<boolean>, disconnect: () => void) {
  let current: Promise<boolean> | undefined
  async function bounded() {
    const controller = new AbortController()
    let timer: NodeJS.Timeout | undefined
    try {
      const deadline = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => {
          controller.abort()
          disconnect()
          resolve(false)
        }, 6500)
      })
      return await Promise.race([probe(controller.signal), deadline])
    } catch {
      return false
    } finally {
      clearTimeout(timer)
    }
  }
  return () =>
    (current ??= bounded().finally(() => {
      current = undefined
    }))
}
