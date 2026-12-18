import { expect, test } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { parseEnv } from '../src/config/env.ts'
const origin = 'http://127.0.0.1:5173'
const app = (ready = async () => true) => request(createApp(ready, origin, true))

test('TEST-009 zero providers, required local infrastructure, bounded cap and safe errors', () => {
  const env = { DATABASE_URL:'postgresql://test:fixture@127.0.0.1:5433/job_finder_test',
    REDIS_URL:'redis://127.0.0.1:6379' }
  expect(parseEnv(env).PORT).toBe(3000)
  expect(() => parseEnv({})).toThrow(/DATABASE_URL/)
  expect(() => parseEnv({...env, SEARCH_HTTP_ATTEMPT_CAP:'301'})).toThrow(/SEARCH_HTTP/)
  expect(() => parseEnv({...env, DATABASE_URL:'fixture'})).toThrow(/^Invalid configuration: DATABASE_URL$/)
})
test('liveness is independent, uncached and protected', async () => {
  const res = await app().get('/api/health').set('Origin',origin).expect(200)
  expect(res.body).toEqual({success:true,message:'Running',data:{status:'ok'}})
  expect(res.headers['x-request-id']).toBeTruthy()
  expect(res.headers['content-security-policy']).toBeTruthy()
  expect(res.headers['cache-control']).toBe('no-store')
  expect(res.headers['access-control-allow-origin']).toBe(origin)
  await app().get('/api/health').set('Origin','https://example.invalid').expect(403)
  for (const from of [undefined,origin,'https://example.invalid']) {
    const req = app().get('/api/health').set('Host','foreign.invalid')
    if (from) req.set('Origin',from)
    await req.expect(403)
  }
  await app().post('/').send({text:'a'.repeat(17000)}).expect(413)
  await app().post('/').type('json').send('{').expect(400)
})
test('readiness hides internal errors', async () => {
  await app().get('/api/health/ready').expect(200)
  const res = await app(async () => {throw Error('private-fixture')}).get('/api/health/ready').expect(503)
  expect(res.text).not.toContain('private-fixture')
  expect(res.body.errorCode).toBe('NOT_READY')
  expect(res.body.requestId).toBe(res.headers['x-request-id'])
})
test('rate limit is enforced', async () => {
  const client = app()
  for(let i=0;i<120;i++) await client.get('/api/health').expect(200)
  await client.get('/api/health').expect(429)
})
