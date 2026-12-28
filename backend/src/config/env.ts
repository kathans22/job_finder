import { z } from 'zod'

function local(protocol: string) {
  return z.string().refine(
    (value) => {
      if (!URL.canParse(value)) return false
      const u = new URL(value)
      return (
        u.hostname === '127.0.0.1' &&
        protocol === u.protocol &&
        !u.search &&
        !u.hash &&
        !value.includes('?')
      )
    },
    { abort: true }
  )
}

const config = z.object({
  PORT: z.coerce.number().int().min(1024).max(65535).default(3000),
  ALLOWED_ORIGIN: z
    .string()
    .regex(/^http:\/\/127\.0\.0\.1:[0-9]{4,5}$/)
    .refine((v) => URL.canParse(v))
    .default('http://127.0.0.1:5173'),
  DATABASE_URL: local('postgresql:').refine((v) => {
    const u = new URL(v)
    return !!u.username && !!u.password && /^\/job_finder(_test)?$/.test(u.pathname) && u.port === '5433'
  }),
  REDIS_URL: local('redis:').refine((v) => ['6379', '6380'].includes(new URL(v).port)),
  SEARCH_HTTP_ATTEMPT_CAP: z.coerce.number().int().min(1).max(300).default(300)
})

export function parseEnv(input: NodeJS.ProcessEnv) {
  const result = config.safeParse(input)
  if (!result.success) {
    throw new Error(
      'Invalid configuration: ' + result.error.issues.map((i) => i.path.join('.')).join(', ')
    )
  }
  return result.data
}
