import axios from 'axios'
import { z } from 'zod'
import { accessSession, failure, health, loginChallenge, signedOut, systemStatus } from '@job/shared'

const origin = z
  .url()
  .refine((value) => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' && value === url.origin
  })
  .parse(import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:3000')
const api = axios.create({ baseURL: origin, timeout: 3000, withCredentials: true })
export class AccessError extends Error {
  status: number
  constructor(
    status: number,
    message: string,
    readonly code = ''
  ) {
    super(message)
    this.status = status
  }
}
export function safeError(body: unknown) {
  const error = failure.safeParse(body)
  return new Error(
    error.success && error.data.errorCode === 'NOT_READY'
      ? 'Local services unavailable'
      : 'API unavailable'
  )
}
api.interceptors.response.use(
  (res) => res,
  (err: unknown) => {
    const response = axios.isAxiosError(err) ? err.response : undefined
    const status = response?.status ?? 0
    if (status === 401 && typeof window !== 'undefined' && response?.config.url !== '/api/auth/login') {
      window.dispatchEvent(new Event('jf:unauthorized'))
    }
    const parsed = failure.safeParse(response?.data)
    const code =
      parsed.success &&
      ['CONFIRM_ZERO', 'DUPLICATE', 'STALE_REVISION', 'INVALID_CURSOR'].includes(parsed.data.errorCode)
        ? parsed.data.errorCode
        : ''
    return Promise.reject(new AccessError(status, safeError(response?.data).message, code))
  }
)
export async function currentSession() {
  return accessSession.parse((await api.get('/api/auth/session')).data).data
}
export async function signIn(passcode: string) {
  const { csrfToken } = loginChallenge.parse((await api.get('/api/auth/challenge')).data).data
  const response = await api.post(
    '/api/auth/login',
    { passcode },
    { headers: { 'X-CSRF-Token': csrfToken } }
  )
  return accessSession.parse(response.data).data
}
export async function signOut(csrfToken: string) {
  const response = await api.post('/api/auth/logout', {}, { headers: { 'X-CSRF-Token': csrfToken } })
  signedOut.parse(response.data)
}
export async function checkHealth() {
  return health.parse((await api.get('/api/health')).data).data.status
}
export async function checkSystem(signal: AbortSignal) {
  const response = await api.get('/api/system/status', { signal })
  return systemStatus.parse(response.data).data
}

export async function websiteRequest<T>(
  schema: z.ZodType<T>,
  signal: AbortSignal,
  path: string,
  write?: { csrf: string; method: 'post' | 'patch' | 'delete'; data: unknown }
) {
  const response = await api.request({
    url: '/api/websites' + path,
    signal,
    method: write?.method ?? 'get',
    ...(write && { data: write.data, headers: { 'X-CSRF-Token': write.csrf } })
  })
  signal.throwIfAborted()
  return z.object({ success: z.literal(true), data: schema }).parse(response.data).data
}
