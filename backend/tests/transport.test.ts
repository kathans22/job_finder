import { expect, test, vi } from 'vitest'
import request from 'supertest'
import { failure } from '@job/shared'
import { createApp } from '../src/app.ts'

test('TEST-012 one bounded transport failure yields only a safe shared envelope', async () => {
  const canary = 'JF_FIXTURE_012_PRIVATE'
  const transport = vi.fn(async (): Promise<boolean> => { throw new Error(canary) })
  const network = vi.fn(() => { throw new Error('Unexpected provider request') })
  vi.stubGlobal('fetch', network)
  try {
    const response = await request(createApp(transport, 'http://127.0.0.1:5173', true))
      .get('/api/health/ready')
      .set('Authorization', 'Bearer ' + canary)
      .timeout({ deadline: 3000 })
      .expect(503)
    expect(failure.parse(response.body).errorCode).toBe('NOT_READY')
    expect(response.text + JSON.stringify(response.headers)).not.toContain(canary)
    expect(transport).toHaveBeenCalledTimes(1)
    expect(network).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
