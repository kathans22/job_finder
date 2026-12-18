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
