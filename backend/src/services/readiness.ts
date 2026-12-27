import { websiteSetup } from './websites.ts'
import { databasePool, damaged } from '../db/pool.ts'
import { readStatus } from '../repositories/dispatch.ts'
import { statusProbe } from './systemStatus.ts'
import { Redis } from 'ioredis'

export function dependencies(database: string, redis: string, requireRegistry = false) {
  const pool = databasePool(database)
  const cache = new Redis(redis, {
    lazyConnect: true,
    // Setting TCP_NODELAY during connect loses peer metadata on Windows with Node 26.
    noDelay: process.platform !== 'win32',
    enableOfflineQueue: false,
    retryStrategy: () => null,
    connectTimeout: 2000,
    commandTimeout: 2000,
    maxRetriesPerRequest: 0
  })
  if (process.platform === 'win32') {
    cache.on('connect', () => {
      const socket = cache.stream
      if (socket && !socket.destroyed && !socket.connecting) socket.setNoDelay(true)
    })
  }
  cache.on('error', () => console.warn('Cache unavailable'))
  let currentPing: Promise<boolean> | undefined
  async function checkCache() {
    if (cache.status !== 'ready') await cache.connect()
    return (await cache.ping()) === 'PONG'
  }
  const ping = () =>
    (currentPing ??= checkCache().finally(() => {
      currentPing = undefined
    }))
  async function probe(signal: AbortSignal) {
    const client = await pool.connect()
    if (signal.aborted) {
      client.release(true)
      return false
    }
    const drop = () => client.release(true)
    signal.addEventListener('abort', drop, { once: true })
    try {
      if (requireRegistry) await websiteSetup(client)
      else await client.query('SELECT 1')
    } finally {
      signal.removeEventListener('abort', drop)
      if (!signal.aborted) client.release(damaged(client))
    }
    signal.throwIfAborted()
    return ping()
  }
  return {
    pool,
    status: statusProbe(
      () => readStatus(pool),
      ping,
      requireRegistry ? () => websiteSetup(pool) : undefined
    ),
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
