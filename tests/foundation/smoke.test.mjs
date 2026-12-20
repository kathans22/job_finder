import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { createServer as createVite } from 'vite'
const base = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, TEMP: process.env.TEMP,
  TMP: process.env.TMP, NODE_ENV:'test' }
const invalid = spawnSync(process.execPath,['backend/src/server.ts'],{env:base,encoding:'utf8',timeout:10000})
assert.equal(invalid.status,1)
assert.match(invalid.stderr,/DATABASE_URL/)
const live = process.argv.includes('--local-test')
const password = live ? process.env.JF_RUNTIME_FIXTURE : randomUUID()
if (!password) throw Error('Missing isolated fixture')
const env = {...base, PORT:'13001', DATABASE_URL:'postgresql://job_runtime:'+encodeURIComponent(password)+'@127.0.0.1:5433/job_finder_test',
  REDIS_URL:'redis://127.0.0.1:6380'}
const noOwner = spawnSync(process.execPath,['backend/src/server.ts'],{env,encoding:'utf8',timeout:10000})
assert.equal(noOwner.status,1)
assert.match(noOwner.stderr,/JOB_FINDER_PASSCODE/)
env.JOB_FINDER_PASSCODE = randomUUID()
async function check(file,args,url,extra,verify) {
  const start = performance.now()
  const child = spawn(process.execPath,['--import','./tests/foundation/egress.mjs',file,...args],{env:extra,stdio:['ignore','pipe','pipe']})
  let output = ''
  child.stdout.on('data', chunk => {output += chunk})
  child.stderr.on('data', chunk => {output += chunk})
  try {
    for(let i=0;i<100;i++){
      assert.equal(child.exitCode,null)
      if (!output.includes('API listening on loopback')) {
        await delay(100)
        continue
      }
      const res = await fetch(url,{signal:AbortSignal.timeout(1000)}).catch(()=>null)
      if(res) {
        assert.equal(res.status,200)
        console.log(file,'startup ms',Math.round(performance.now()-start))
        await verify(res)
        const sensitive = [env.JOB_FINDER_PASSCODE,randomUUID(),randomUUID()]
        const origin='http://127.0.0.1:5173'
        for(const [index,status] of [[1,401],[2,400],[0,200]]) {
          const challenge=await fetch(new URL('/api/auth/challenge',url),{headers:{origin}})
          assert.equal(challenge.status,200)
          const cookie=challenge.headers.get('set-cookie').split(';')[0]
          const csrf=(await challenge.json()).data.csrfToken
          sensitive.push(cookie.split('=')[1],csrf)
          const login=await fetch(new URL('/api/auth/login',url),{
            method:'POST',headers:{origin,cookie,'Content-Type':'application/json','X-CSRF-Token':csrf},
            body:JSON.stringify({passcode:index===2?[sensitive[index]]:sensitive[index]})
          })
          assert.equal(login.status,status)
          if(status===200){
            const session=login.headers.getSetCookie().find(v=>v.startsWith('jf_session=')).split(';')[0]
            const proof=(await login.json()).data.csrfToken
            sensitive.push(session.split('=')[1],proof)
            const logout=await fetch(new URL('/api/auth/logout',url),{
              method:'POST',headers:{origin,cookie:session,'X-CSRF-Token':proof}
            })
            assert.equal(logout.status,200)
          }
        }
        await delay(100)
        assert.ok(sensitive.every(value=>!output.includes(value)))
        assert.ok(output.includes('fixture-guard-active'))
        assert.ok(!output.includes('unexpected-egress'))
        if (live) {
          const timings = []
          for (let round=0; round<3; round++) {
            for (let i=0; i<30; i++) {
              const then = performance.now()
              const health = await fetch(url,{signal:AbortSignal.timeout(2000)})
              assert.equal(health.status,200)
              await health.json()
              timings.push(performance.now()-then)
              await delay(340)
            }
          }
          const metrics = output.split('\n').find(line=>line.startsWith('{"lagP95Ms"'))
          assert.ok(metrics,'missing 30 s telemetry')
          const sample = JSON.parse(metrics)
          timings.sort((a,b)=>a-b)
          console.log('90 sequential liveness calls p50/p95 ms',timings[44],timings[85],sample)
          assert.ok(sample.samples>1000 && sample.lagP95Ms<=20 && sample.lagP99Ms<=100)
          assert.ok(output.includes('fixture-socket-5433') && output.includes('fixture-socket-6380'))
        }
        await delay(100)
        assert.ok(!output.includes('unexpected-egress'))
        assert.ok(!output.includes(password) && !output.includes('fixture-private'))
        assert.ok(!output.includes(env.JOB_FINDER_PASSCODE))
        return
      }
      await delay(100)
    }
    throw Error('Startup timeout')
  } finally {
    if(child.exitCode===null) {const exit = once(child,'exit'); child.kill(); await exit}
  }
}
const offline = createServer(socket => socket.destroy())
if (!live) {
  offline.listen(5433,'127.0.0.1')
  await once(offline,'listening')
}
try {
await check(live ? 'node_modules/.cache/job-api/server.js' : 'backend/src/server.ts',[],'http://127.0.0.1:13001/api/health',env,async res=>{
  assert.equal((await res.json()).data.status,'ok')
  const privateUrl = new URL('/api/settings',res.url)
  assert.equal((await fetch(privateUrl)).status,401)
  await fetch(res.url + '?q=fixture-private',{headers:{Authorization:'Bearer fixture-private'}})
  const ready = await fetch(res.url+'/ready',{signal:AbortSignal.timeout(8000)})
  assert.equal(ready.status,live?200:503)
  const concurrent = await Promise.all(Array.from({length:4},()=>fetch(res.url+'/ready',{signal:AbortSignal.timeout(8000)})))
  assert.ok(concurrent.every(response=>response.status===ready.status))
  console.log('readiness',ready.status)
})
} finally { if (!live) offline.close() }
const web = await createVite({ root: 'frontend', server: {host:'127.0.0.1',port:15173,strictPort:true} })
try {
  await web.listen()
  assert.equal(web.httpServer.address().port,15173)
  const res = await fetch('http://127.0.0.1:15173')
  assert.equal(res.status,200)
  assert.match(await res.text(),/src\/main.tsx/)
  console.log('Vite shell served')
} finally { await web.close() }
