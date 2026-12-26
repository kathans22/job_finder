import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { systemStatus } from '@job/shared'
import { dependencies } from '../../backend/src/services/readiness.ts'
import { createApp } from '../../backend/src/app.ts'
import { ownerVerifier } from '../../backend/src/access.ts'

export async function operator(ctx) {
  const origin = 'http://127.0.0.1:15173'
  const url = 'http://127.0.0.1:13001/api/'
  const pass = randomUUID()
  const clients = dependencies(ctx.runtimeUrl, ctx.redis)
  const server = createApp(
    clients.ready,
    origin,
    true,
    13001,
    ownerVerifier(pass),
    clients.status
  ).listen(13001, '127.0.0.1')
  let closed = false
  const close = async () => {
    if (closed) return
    closed = true
    const done = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await done
    await clients.close()
  }
  try {
    await once(server, 'listening')
    const call = (path, headers = {}, opts = {}) =>
      fetch(url + path, {
        ...opts,
        headers: { Origin: origin, Connection: 'close', ...headers },
        redirect: 'error',
        signal: AbortSignal.timeout(4000)
      })
    const cookie = (r, name) =>
      r.headers
        .getSetCookie()
        .find((c) => c.startsWith(name + '='))
        .split(';')[0]
    const challenge = await call('auth/challenge')
    const csrf = (await challenge.json()).data.csrfToken
    const login = await call(
      'auth/login',
      {
        Cookie: cookie(challenge, 'jf_challenge'),
        'X-CSRF-Token': csrf,
        'Content-Type': 'application/json'
      },
      { method: 'POST', body: JSON.stringify({ passcode: pass }) }
    )
    assert.equal(login.status, 200)
    const session = cookie(login, 'jf_session')
    const token = (await login.json()).data.csrfToken
    const status = async () => {
      const response = await call('system/status', { Cookie: session })
      assert.equal(response.status, 200, 'Status HTTP ' + response.status)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      const data = await response.json()
      for (const secret of [pass, token, ctx.project, ctx.runtimeUrl, ctx.redis, session])
        assert.ok(!JSON.stringify(data).includes(secret))
      return systemStatus.parse(data).data
    }
    async function workspace() {
      // The child receives no database or Redis credentials. Never echo test output.
      const result = await promisify(execFile)(
        process.execPath,
        [
          'node_modules/vitest/vitest.mjs',
          'run',
          'frontend/tests/workerStatus.test.tsx',
          '-t',
          'TEST-019 isolated owner workspace',
          '--reporter=verbose'
        ],
        {
          env: { ...ctx.base, JF_UI_FIXTURE: pass, VITE_API_URL: 'http://127.0.0.1:13001' },
          timeout: 45000
        }
      ).catch(() => {
        throw Error('Workspace fixture failed')
      })
      assert.ok(result.stdout.includes('WORKSPACE_OBSERVED'))
      for (const value of [pass, token, session])
        assert.ok(!(result.stdout + result.stderr).includes(value))
    }
    return { status, close, clients, session, call, workspace }
  } catch (e) {
    await close()
    throw e
  }
}
export async function absent(ctx) {
  const api = await operator(ctx)
  try {
    const data = await api.status()
    assert.equal(data.database, 'ready')
    assert.equal(data.redis, 'ready')
    assert.equal(data.worker, 'offline')
    assert.equal(data.maintenance, 'offline')
    assert.equal(data.workerHeartbeatAt, null)
    assert.equal(data.degraded, true)
    assert.equal((await api.call('health/ready')).status, 200)
    ctx.compose('stop', '-t', '2', 'redis')
    try {
      const partial = await api.status()
      assert.equal(partial.redis, 'unavailable')
      assert.equal(partial.database, 'ready')
      assert.ok(partial.reasons.includes('REDIS'))
    } finally {
      ctx.compose('up', '-d', '--wait', '--pull', 'never', '--no-deps', 'redis')
    }
    assert.equal((await api.status()).redis, 'ready')
    await api.workspace()
    assert.equal((await api.call('system/status', { Cookie: api.session })).status, 401)
    console.log(
      'TEST-019 React workspace signed in, showed offline warning and cleared status on logout'
    )
    console.log('TEST-019 real owner login, healthy services with worker absent passed')
  } finally {
    await api.close()
  }
}
