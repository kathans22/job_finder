import { expect, test, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { systemStatus, type StatusData } from '@job/shared'
import { createApp } from '../src/app.ts'
import { project, statusProbe } from '../src/services/systemStatus.ts'

const now = Date.parse('2025-08-01T00:00:00.000Z')
const ago = (ms: number) => new Date(now - ms).toISOString()
const observation = {
  now: ago(0),
  heartbeat: ago(20000),
  maintenance: ago(60000),
  reconciled: ago(30000),
  draining: false,
  queued: 1,
  oldest: ago(30000),
  orphan: false
}
const ready = project(observation, 'ready', 'ready')
const origin = 'http://127.0.0.1:5173'
const path = '/api/system/status'
const canary = randomUUID()

test('TEST-019 projects independent DB-clock thresholds, repairs, limits and shutdown', () => {
  expect(ready.reasons).toEqual([])
  expect(ready.degraded).toBe(false)
  expect(ready.oldestDueLagMs).toBe(30000)
  expect(project({ ...observation, oldest: ago(30001) }, 'ready', 'ready').reasons).toEqual(['OVERDUE'])
  const stale = project(
    {
      ...observation,
      heartbeat: ago(20001),
      maintenance: ago(60001),
      oldest: ago(30001),
      orphan: true,
      reconciled: null
    },
    'ready',
    'unavailable'
  )
  expect(stale).toMatchObject({
    worker: 'stale',
    maintenance: 'stale',
    degraded: true,
    reasons: ['REDIS', 'WORKER', 'MAINTENANCE', 'OVERDUE', 'REPAIR', 'ORPHAN']
  })
  expect(
    project(
      { ...observation, heartbeat: ago(60001), maintenance: ago(90001), oldest: ago(99999999) },
      'ready',
      'ready'
    )
  ).toMatchObject({ worker: 'offline', maintenance: 'offline', oldestDueLagMs: 86400000 })
  expect(
    project({ ...observation, draining: true, oldest: ago(-5000) }, 'ready', 'ready')
  ).toMatchObject({ worker: 'draining', maintenance: 'draining', oldestDueLagMs: 0 })
  expect(
    project({ ...observation, draining: true, heartbeat: ago(70000) }, 'ready', 'ready').worker
  ).toBe('offline')
  expect(
    project(
      { ...observation, heartbeat: null, maintenance: null, queued: 0, oldest: null },
      'ready',
      'ready'
    )
  ).toMatchObject({ worker: 'offline', maintenance: 'offline', queuedCount: 0, oldestDueLagMs: null })
})
test('TEST-019 bounds and coalesces live probes without caching late success', async () => {
  vi.useFakeTimers()
  try {
    const slow = Promise.withResolvers<typeof observation>()
    const read = vi.fn(async () => observation).mockReturnValueOnce(slow.promise)
    const status = statusProbe(read, async () => true)
    const first = status()
    expect(status()).toBe(first)
    await vi.advanceTimersByTimeAsync(2500)
    expect(await first).toMatchObject({
      database: 'unknown',
      redis: 'ready',
      worker: 'unknown',
      maintenance: 'unknown',
      queuedCount: null,
      reasons: ['DATABASE']
    })
    slow.resolve(observation)
    expect(await status()).toEqual(ready)
    expect(read).toHaveBeenCalledTimes(2)
    const noRedis = statusProbe(
      async () => observation,
      () => new Promise(() => {})
    )()
    await vi.advanceTimersByTimeAsync(2500)
    expect(await noRedis).toMatchObject({ worker: 'ready', redis: 'unknown', reasons: ['REDIS'] })
    const failed = async () => {
      throw Error(canary)
    }
    expect(await statusProbe(failed, failed)()).toBeNull()
    expect(await statusProbe(failed, async () => true)()).toMatchObject({
      database: 'unavailable',
      lastReconciledAt: null
    })
    expect(await statusProbe(async () => observation, failed)()).toMatchObject({ redis: 'unavailable' })
  } finally {
    vi.useRealTimers()
  }
})
async function session(probe: () => Promise<StatusData | null>) {
  const client = request(
    createApp(
      async () => true,
      origin,
      true,
      undefined,
      async (value) => value === canary,
      probe
    )
  )
  const challenge = await client.get('/api/auth/challenge').set('Origin', origin).expect(200)
  const login = await client
    .post('/api/auth/login')
    .set('Origin', origin)
    .set('Cookie', challenge.headers['set-cookie'][0].split(';')[0])
    .set('X-CSRF-Token', challenge.body.data.csrfToken)
    .send({ passcode: canary })
    .expect(200)
  const cookie = Array.from<string>(login.headers['set-cookie'])
    .find((c) => c.startsWith('jf_session='))!
    .split(';')[0]
  return { client, cookie, expiresAt: login.body.data.expiresAt }
}
test('TEST-019 owner checks precede observations and public health remains generic', async () => {
  const read = vi.fn(async () => observation)
  const ping = vi.fn(async () => true)
  const probe = vi.fn(statusProbe(read, ping))
  const { client, cookie, expiresAt } = await session(probe)
  const check = () => client.get(path).set('Cookie', cookie)
  await client.get(path).expect(401)
  await check().set('Origin', 'http://127.0.0.1:6666').expect(403)
  await check().set('Host', 'localhost').expect(403)
  await client.post(path).set('Cookie', cookie).expect(403)
  for (const url of ['/api/health', '/api/health/ready']) {
    const result = await client.get(url).expect(200)
    expect(Object.keys(result.body.data)).toEqual(['status'])
  }
  expect(probe).not.toHaveBeenCalled()
  expect(read).not.toHaveBeenCalled()
  expect(ping).not.toHaveBeenCalled()
  const response = await check().expect('Cache-Control', 'no-store').expect(200)
  expect(systemStatus.parse(response.body).data).toEqual(ready)
  expect(response.text).not.toContain(canary)
  const clock = vi.spyOn(Date, 'now').mockReturnValue(expiresAt)
  try {
    await check().expect(401)
  } finally {
    clock.mockRestore()
  }
  expect(probe).toHaveBeenCalledTimes(1)
  expect(read).toHaveBeenCalledTimes(1)
  expect(ping).toHaveBeenCalledTimes(1)
})
test('TEST-019 unavailable and invalid results fail closed, rate limit blocks probes', async () => {
  const probe = vi
    .fn(async () => ready as StatusData | null)
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce(Error(canary))
    .mockResolvedValueOnce({ ...ready, private: canary } as StatusData)
  const { client, cookie } = await session(probe)
  for (let i = 0; i < 118; i++) {
    const response = await client
      .get(path)
      .set('Cookie', cookie)
      .expect(i < 3 ? 503 : 200)
    expect(response.text).not.toContain(canary)
  }
  await client.get(path).set('Cookie', cookie).expect(429)
  expect(probe).toHaveBeenCalledTimes(118)
})
