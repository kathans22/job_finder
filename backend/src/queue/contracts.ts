import { z } from 'zod'

export const lanes = ['maintenance', 'delivery', 'search'] as const
export type Lane = (typeof lanes)[number]
export const actions = {
  SUBMIT: 'search',
  POLL: 'search',
  FETCH: 'search',
  WAKE: 'maintenance',
  SETTLE: 'maintenance',
  PULSE: 'maintenance',
  DELIVERY: 'delivery'
} as const
export type Action = keyof typeof actions
export const concurrency = { search: 3, maintenance: 1, delivery: 1 }
const uuid = z.uuid()
const generation = z.number().int().min(1).max(2147483647)
const envelope = z.strictObject({ id: uuid, generation })
export type Ticket = z.infer<typeof envelope> & {
  logical: string
  action: Action
  ticket: string
  delay: number
}
export type Lease = {
  id: string
  epoch: string
  fence: string
  action: Action
  attempt: string | null
  context: string
  native: string | null
}
export const identity = (logical: string, g: number) => 'jf-' + logical + '-g' + g

export function delivery(lane: Lane, name: string, id: string | undefined, data: unknown) {
  const parsed = envelope.safeParse(data)
  const action = name.startsWith('v1-') ? (name.slice(3) as Action) : undefined
  const logical = id?.slice(3, 39)
  if (
    !parsed.success ||
    !action ||
    !Object.hasOwn(actions, action) ||
    actions[action] !== lane ||
    !logical ||
    !uuid.safeParse(logical).success ||
    id !== identity(logical, parsed.data.generation)
  )
    return null
  return { ...parsed.data, action, logical }
}

export function fixtureConfig(env: NodeJS.ProcessEnv) {
  const config = z
    .object({
      NODE_ENV: z.literal('test'),
      JF_QUEUE_NAMESPACE: z.string().regex(/^jfcheck[0-9a-f]{16}$/),
      JF_QUEUE_BINDING: uuid,
      JF_FIXTURE_KEY: z.string().regex(/^[0-9a-f]{64}$/),
      DATABASE_URL: z
        .string()
        .regex(/^postgresql:\/\/job_runtime:[a-f0-9]{48}@127\.0\.0\.1:5433\/job_finder_test$/),
      REDIS_URL: z.literal('redis://127.0.0.1:6380')
    })
    .safeParse(env)
  if (!config.success) throw Error('Isolated worker configuration required')
  const v = config.data
  return {
    namespace: v.JF_QUEUE_NAMESPACE,
    binding: v.JF_QUEUE_BINDING,
    key: Buffer.from(v.JF_FIXTURE_KEY, 'hex'),
    database: v.DATABASE_URL,
    redis: v.REDIS_URL
  }
}
export type FixtureConfig = ReturnType<typeof fixtureConfig>
