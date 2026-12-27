import { statusData, type StatusData, type RegistrySetup } from '@job/shared'
import type { Observation } from '../repositories/dispatch.ts'

export function project(
  o: Observation | null,
  database: StatusData['database'],
  redis: StatusData['redis']
): StatusData {
  const now = o ? Date.parse(o.now) : 0
  const utc = (value?: string | null) => (value == null ? null : new Date(value).toISOString())
  const age = (value: string | null) => (value === null ? Infinity : now - Date.parse(value))
  function activity(time: string | null, stale: number, offline: number) {
    if (!o) return 'unknown'
    if (o.draining && age(o.heartbeat) <= 60000) return 'draining'
    if (age(time) > offline) return 'offline'
    if (age(time) > stale) return 'stale'
    return 'ready'
  }
  const worker = activity(o?.heartbeat ?? null, 20000, 60000)
  const maintenance = activity(o?.maintenance ?? null, 60000, 90000)
  const lag = o?.oldest ? Math.max(0, Math.min(86400000, age(o.oldest))) : null
  const reasons: StatusData['reasons'] = []
  if (database !== 'ready') reasons.push('DATABASE')
  if (redis !== 'ready') reasons.push('REDIS')
  if (o) {
    if (worker !== 'ready') reasons.push('WORKER')
    if (maintenance !== 'ready') reasons.push('MAINTENANCE')
    if (lag !== null && lag > 30000) reasons.push('OVERDUE')
    if (age(o.reconciled) > 30000) reasons.push('REPAIR')
    if (o.orphan) reasons.push('ORPHAN')
  }
  return statusData.parse({
    api: 'online',
    database,
    redis,
    worker,
    maintenance,
    workerHeartbeatAt: utc(o?.heartbeat),
    maintenanceHeartbeatAt: utc(o?.maintenance),
    lastReconciledAt: utc(o?.reconciled),
    oldestDueLagMs: lag,
    queuedCount: o?.queued ?? null,
    degraded: reasons.length > 0,
    reasons
  })
}

// Coalesce concurrent requests but never cache a completed owner observation.
export function statusProbe(
  read: () => Promise<Observation>,
  ping: () => Promise<boolean>,
  registry?: () => Promise<RegistrySetup>
) {
  let pending: Promise<StatusData | null> | undefined
  async function sample() {
    let observation: Observation | null = null
    let database: StatusData['database'] = 'unknown'
    const cacheState: Pick<StatusData, 'redis'> = { redis: 'unknown' }
    let setup: RegistrySetup = { state: 'unknown', eligibleCount: null }
    const websites = registry?.().then(
      (value) => {
        setup = value
      },
      () => undefined
    )
    const db = read().then(
      (value) => {
        observation = value
        database = 'ready'
      },
      () => {
        database = 'unavailable'
      }
    )
    const cache = ping().then(
      (ok) => {
        cacheState.redis = ok ? 'ready' : 'unavailable'
      },
      () => {
        cacheState.redis = 'unavailable'
      }
    )
    let timer: NodeJS.Timeout | undefined
    try {
      await Promise.race([
        Promise.all([db, cache, websites]),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 2500)
        })
      ])
      if (!observation && cacheState.redis !== 'ready') return null
      const result = project(observation, database, cacheState.redis)
      if (registry) result.registry = setup
      return result
    } finally {
      clearTimeout(timer)
    }
  }
  return () =>
    (pending ??= sample().finally(() => {
      pending = undefined
    }))
}
