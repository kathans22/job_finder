import axios from 'axios'
import { z } from 'zod'
import { failure, health } from '@job/shared'

const origin = z
  .url()
  .refine((value) => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' && value === url.origin
  })
  .parse(import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:3000')
const api = axios.create({ baseURL: origin, timeout: 3000 })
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
  (err: unknown) => Promise.reject(safeError(axios.isAxiosError(err) ? err.response?.data : undefined))
)
export async function checkHealth() {
  return health.parse((await api.get('/api/health')).data).data.status
}
