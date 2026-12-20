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
