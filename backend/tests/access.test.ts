import { randomUUID } from 'node:crypto'
import { expect, test, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { ownerVerifier } from '../src/access.ts'
import { accessSession } from '@job/shared'

const origin='http://127.0.0.1:5173'
const phrase=randomUUID()
const verify=ownerVerifier(phrase)
function fixture(site=origin) {
  return request(createApp(async()=>true,site,true,undefined,verify))
}
type Http = ReturnType<typeof fixture>
function sessionHeader(r:request.Response):string {
  const header=Array.from<string>(r.headers['set-cookie']).find(v=>v.startsWith('jf_session='))
  if(!header) throw Error('Missing session cookie')
  return header
}
function sessionCookie(r:request.Response) {return sessionHeader(r).split(';')[0]}
async function challenge(client:Http, from=origin){
  const c=await client.get('/api/auth/challenge').set('Origin',from).expect(200)
  return {cookie:c.headers['set-cookie'][0].split(';')[0],csrf:c.body.data.csrfToken}
}
async function login(client:Http,value=phrase,from=origin,status=200){
  const c=await challenge(client,from)
  return client.post('/api/auth/login').set('Cookie',c.cookie).set('Origin',from)
    .set('X-CSRF-Token',c.csrf).send({passcode:value}).expect(status)
}

test('TEST-014 missing or short owner input fails closed without revealing it',()=>{
  for(const value of [undefined,'','fixture-private',' '.repeat(16),'a'.repeat(257)]){
    expect(()=>ownerVerifier(value)).toThrow(/^Invalid configuration: JOB_FINDER_PASSCODE$/)
  }
})

test('anonymous APIs, downloads and settings are unavailable, health remains minimal',async()=>{
  const client=fixture()
  for(const path of ['/api/auth/session','/api/system/status','/api/settings','/downloads/a.xlsx','/api/downloads/x','/api/auth/logout']){
    await client.get(path).set('X-Forwarded-For','127.0.0.1').expect(401)
  }
  await client.post('/api/settings').set('Origin',origin).send({owner:'owner'}).expect(401)
  await client.post('/api/auth/logout').set('Origin',origin).expect(401)
  const h=await client.get('/api/health').expect(200)
  expect(h.body.data).toEqual({status:'ok'})
  expect(h.headers['set-cookie']).toBeUndefined()
})

test('login requires exact origin, challenge cookie, header and JSON',async()=>{
  const client=fixture()
  const c=await challenge(client)
  for(const from of [undefined,'null','https://example.invalid']){
    const req=client.post('/api/auth/login').set('Cookie',c.cookie).set('X-CSRF-Token',c.csrf)
    if(from)req.set('Origin',from)
    await req.send({passcode:phrase}).expect(403)
  }
  await client.post('/api/auth/login').set('Origin',origin).set('Cookie',c.cookie).send({passcode:phrase}).expect(403)
  await client.post('/api/auth/login').set('Origin',origin).set('X-CSRF-Token',c.csrf).send({passcode:phrase}).expect(403)
  await client.post('/api/auth/login').set('Origin',origin).set('Cookie',c.cookie).set('X-CSRF-Token',c.csrf)
    .type('form').send({passcode:phrase}).expect(403)
  const preflight=await client.options('/api/auth/login').set('Origin',origin)
    .set('Access-Control-Request-Method','POST').expect(204)
  expect(preflight.headers['access-control-allow-credentials']).toBe('true')
  expect(preflight.headers['access-control-allow-origin']).toBe(origin)
})

test('challenges expire and are consumed once, including during overlapping requests',async()=>{
  const pending=Promise.withResolvers<boolean>()
  const started=Promise.withResolvers<void>()
  const client=request(createApp(async()=>true,origin,true,undefined,async()=>{
    started.resolve()
    return pending.promise
  }))
  const send=(c:Awaited<ReturnType<typeof challenge>>)=>client.post('/api/auth/login')
    .set('Cookie',c.cookie).set('Origin',origin).set('X-CSRF-Token',c.csrf).send({passcode:phrase})
  const a=await challenge(client)
  const b=await challenge(client)
  const first=send(a).expect(200).then(()=>{})
  await started.promise
  try {
    await send(a).expect(403)
    await send(b).expect(409)
  } finally { pending.resolve(true); await first }
  await send(a).expect(403)
  const expired=await challenge(client)
  const now=vi.spyOn(Date,'now').mockReturnValue(Date.now()+301000)
  try {await send(expired).expect(403)} finally {now.mockRestore()}
})

test('invalid credentials do not disclose values and throttle even with new challenges',async()=>{
  const client=fixture()
  for(let i=0;i<5;i++){
    const r=await login(client,'wrong-canary',origin,401)
    expect(r.text).not.toContain('wrong-canary')
    expect(r.headers['set-cookie'].join()).not.toContain('jf_session=')
  }
  await login(client,phrase,origin,429)
})

test('rotation, CSRF, restart and logout revoke access without leaking cookie material',async()=>{
  const client=fixture()
  const first=await login(client)
  const oldCookie=sessionCookie(first)
  const current=await login(client)
  const cookie=sessionCookie(current)
  const data=accessSession.parse(current.body).data
  expect(cookie).not.toEqual(oldCookie)
  expect(current.text).not.toContain(phrase)
  expect(current.text).not.toContain(cookie.split('=')[1])
  expect(sessionHeader(current)).toMatch(/HttpOnly.*SameSite=Strict/)
  await client.get('/api/auth/session').set('Cookie',oldCookie).expect(401)
  await fixture().get('/api/auth/session').set('Cookie',cookie).expect(401)
  await client.get('/api/auth/session').set('Cookie',cookie+'; '+cookie).expect(401)
  for(const csrf of ['',first.body.data.csrfToken,'invalid']){
    await client.post('/api/auth/logout').set('Origin',origin).set('Cookie',cookie)
      .set('X-CSRF-Token',csrf).expect(403)
  }
  for(const from of [undefined,'https://example.invalid']){
    const req=client.post('/api/auth/logout').set('Cookie',cookie).set('X-CSRF-Token',data.csrfToken)
    if(from)req.set('Origin',from)
    await req.expect(403)
  }
  await client.put('/api/settings').set('Cookie',cookie).set('Origin',origin).expect(403)
  const status=await client.get('/api/auth/session').set('Cookie',cookie).expect(200)
  expect(status.body.data).toEqual(data)
  const logout=await client.post('/api/auth/logout').set('Origin',origin).set('Cookie',cookie)
    .set('X-CSRF-Token',data.csrfToken).expect(200)
  expect(logout.headers['set-cookie'][0]).toContain('jf_session=;')
  await client.get('/api/auth/session').set('Cookie',cookie).expect(401)
})

test('HTTPS origin sets Secure and absolute expiry rejects the old session',async()=>{
  const site='https://127.0.0.1:5173'
  const client=fixture(site)
  const r=await login(client,phrase,site)
  expect(sessionHeader(r)).toContain('Secure')
  const now=vi.spyOn(Date,'now').mockReturnValue(r.body.data.expiresAt)
  try {
    await client.get('/api/auth/session').set('Cookie',sessionCookie(r)).expect(401)
  } finally {now.mockRestore()}
})
