import { z } from 'zod'

export const health = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.object({ status: z.literal('ok') })
})
export const readiness = health.extend({
  data: z.object({ status: z.literal('ready') })
})
export const failure = z.object({
  success: z.literal(false),
  message: z.string(),
  errorCode: z.string(),
  requestId: z.string().uuid().optional()
})

// Public response contracts. Never serialize a session cookie or a passcode.
const csrfToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
export const loginChallenge = health.extend({
  data: z.object({ csrfToken }).strict()
})
export const accessSession = health.extend({
  data: z.object({ csrfToken, expiresAt: z.number().int().positive() }).strict()
})
export const signedOut = health.extend({
  data: z.object({ signedOut: z.literal(true) }).strict()
})
export const loginInput = z.object({ passcode: z.string().min(1).max(256) }).strict()

const service = z.enum(['ready', 'unavailable', 'unknown'])
const activity = z.enum(['ready', 'stale', 'offline', 'draining', 'unknown'])
const observedAt = z.iso.datetime().nullable()
export const statusData = z.strictObject({
  api: z.literal('online'),
  database: service,
  redis: service,
  worker: activity,
  maintenance: activity,
  workerHeartbeatAt: observedAt,
  maintenanceHeartbeatAt: observedAt,
  lastReconciledAt: observedAt,
  oldestDueLagMs: z.number().int().nonnegative().max(86400000).nullable(),
  queuedCount: z.number().int().min(0).max(1001).nullable(),
  degraded: z.boolean(),
  reasons: z
    .array(z.enum(['DATABASE', 'REDIS', 'WORKER', 'MAINTENANCE', 'OVERDUE', 'REPAIR', 'ORPHAN']))
    .max(7)
})
export const systemStatus = z.strictObject({
  success: z.literal(true),
  message: z.string().max(80),
  data: statusData
})
export type StatusData = z.infer<typeof statusData>
