import { once } from 'node:events'
import { expect, test, vi } from 'vitest'
import { createApp } from '../src/app.ts'

test('TEST-011 frontend client parses the real API and sanitizes its errors', async () => {
  const server = createApp(async () => true, 'http://127.0.0.1:5173', true).listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('Missing loopback address')
    vi.stubEnv('NO_PROXY', '127.0.0.1')
    vi.stubEnv('no_proxy', '127.0.0.1')
    vi.stubEnv('VITE_API_URL', 'http://127.0.0.1:' + address.port)
    const { checkHealth } = await import('../../frontend/src/services/api.ts')
    await expect(checkHealth()).resolves.toBe('ok')
    server.closeAllConnections()
    const closed = once(server, 'close')
    server.close()
    await closed
    await expect(checkHealth()).rejects.toThrow(/^API unavailable$/)
  } finally {
    vi.unstubAllEnvs()
    if (server.listening) server.close()
  }
})
