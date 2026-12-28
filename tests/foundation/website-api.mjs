import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import request from 'supertest'
import { Socket,isIP } from 'node:net'
import { channel } from 'node:diagnostics_channel'
import { createApp } from '../../backend/src/app.ts'
import { dependencies } from '../../backend/src/services/readiness.ts'
import { transaction } from '../../backend/src/db/transaction.ts'
import { websiteSnapshot } from '../../backend/src/services/websiteSnapshot.ts'

const origin='http://127.0.0.1:15173'
const root='/api/websites'
export const draft={
  key:'fixture_041',name:'Local listings',sortOrder:42,
  searchDomains:[{searchPrefix:'Jobs.Lever.co/jobs',enabled:true,sortOrder:1}],
  allowedUrlScopes:[{hostname:'jobs.lever.co',pathPrefix:'/jobs',allowSubdomains:false}],
  jobUrlPatterns:['/jobs/[0-9]+'],excludeUrlPatterns:['/private'],
  preservedQueryParams:['id'],removableQueryParams:[],maxQueries:8,maxPages:null
}
export async function apiContext({runtimeUrl,redis},work,network){
  const deps=dependencies(runtimeUrl,redis,true)
  const app=createApp(deps.ready,origin,true,undefined,async value=>value==='local-fixture',deps.status,deps.pool)
  const server=app.listen(0,'127.0.0.1')
  try{
    await once(server,'listening')
    network?.start(server.address().port)
    const api=request(server)
    const cookie=(res,name)=>{
      const values=res.headers['set-cookie'].filter(entry=>entry.startsWith(name+'='))
      assert.equal(values.length,1,'expected exactly one named cookie')
      const pair=values[0].split(';')[0]
      assert.ok(pair.length>name.length+1,'cookie was cleared')
      return pair
    }
    const login=async()=>{
      const challenge=await api.get('/api/auth/challenge').set('Origin',origin).expect(200)
      const session=await api.post('/api/auth/login').set('Origin',origin)
        .set('Cookie',cookie(challenge,'jf_challenge'))
        .set('X-CSRF-Token',challenge.body.data.csrfToken).send({passcode:'local-fixture'}).expect(200)
      return {Cookie:cookie(session,'jf_session'),Origin:origin,
        'X-CSRF-Token':session.body.data.csrfToken}
    }
    const auth=await login()
    await api.get('/api/auth/session').set(auth).expect(200)
    const send=(method,path='',body)=>api[method](root+path).set(auth).send(body)
      .on('response',res=>{
        if(res.status>=400 && process.argv.includes('--registry-diagnostics'))
          console.log('TEST-020',method,res.status,/^[A-Z_]{1,28}$/.test(res.body?.errorCode)?res.body.errorCode:'unknown')
      })
    const get=async(path='')=>(await send('get',path).expect(200)).body.data
    await work({api,auth,login,send,get,deps})
  } finally { server.closeAllConnections();server.close();await deps.close() }
}

function addressClass(host){
  if(!host)return 'missing'
  if(['127.0.0.1','::1','::ffff:127.0.0.1'].includes(host))return 'loopback'
  return isIP(host)?'otherIP':'name'
}

function classify(options) {
  return options?.path?'ipc':addressClass(options?.host)
}

// TCP only, numeric loopback before DNS. Check the address actually attempted,
// the diagnostic-channel event and the connected peer on the very same socket.
function monitor(){
  assert.equal(classify({host:'127.0.0.1'}),'loopback')
  assert.equal(classify({host:'192.0.2.1'}),'otherIP')
  assert.equal(classify({host:'canary.invalid'}),'name')
  assert.equal(classify({path:'pipe'}),'ipc')
  assert.equal(classify({}),'missing')
  const sockets=channel('net.client.socket')
  const connect=Socket.prototype.connect
  const counts={}
  const requested=new WeakMap()
  const pending=new Set()
  let phase='idle'
  let nonlocal=0
  let apiPort
  const count=key=>{counts[key]=(counts[key]??0)+1}
  const observe=({socket})=>{
    const record=requested.get(socket)
    if(!record||record.published) {nonlocal++;return}
    record.published=true
  }
  function guarded(...args){
    const [value,host]=Array.isArray(args[0])?args[0]:args
    const options=typeof value==='object'?value:{port:value,host}
    const category=classify(options)
    const port=Number(options?.port)
    const role=port===5433?'postgres':port===6380?'redis':port===apiPort?'api':'unexpected'
    const key=phase+'.'+role
    count(key+'.attempt.'+category)
    if(category!=='loopback'||options.host!=='127.0.0.1'||role==='unexpected'){
      nonlocal++
      throw Error('Disallowed test connection')
    }
    const record={published:false,attempts:0}
    requested.set(this,record)
    pending.add(this)
    this.on('connectionAttempt',(ip,destination)=>{
      count(key+'.target.'+addressClass(ip))
      if(++record.attempts!==1||ip!=='127.0.0.1'||Number(destination)!==port){
        nonlocal++
        this.destroy()
      }
    })
    this.prependOnceListener('connect',()=>{
      const result=addressClass(this.remoteAddress)
      count(key+'.connected.'+result)
      const peerMatches=()=>this.remoteAddress==='127.0.0.1'&&this.remotePort===port
      if(!record.published||record.attempts!==1) nonlocal++
      if(result==='missing'&&role==='redis'){
        // Never classify absent peer metadata alone as local. Require one
        // exact numeric connectionAttempt, a connected stream and its reply.
        this.once('data',()=>{
          count(key+'.reply.'+addressClass(this.remoteAddress))
          if(!peerMatches() && !(this.remoteAddress===undefined &&
             this.remotePort===undefined && record.attempts===1 &&
             record.published && !this.connecting && !this.destroyed)) nonlocal++
          pending.delete(this)
        })
      }else{
        if(!peerMatches())nonlocal++
        pending.delete(this)
      }
    })
    return connect.apply(this,args)
  }
  sockets.subscribe(observe)
  Socket.prototype.connect=guarded
  return {
    start(port){apiPort=port;phase='startup'},
    phase(name){phase=name},
    async finish(){
      await new Promise(resolve=>setImmediate(resolve))
      Socket.prototype.connect=connect
      sockets.unsubscribe(observe)
      console.log('TEST-020 socket classes',JSON.stringify(counts))
      assert.equal(pending.size,0)
      assert.equal(nonlocal,0)
      for(const role of ['api','postgres','redis']) assert.ok(counts['requests.'+role+'.target.loopback']>0)
    }
  }
}

export async function websiteApi(ctx){
  const {owner}=ctx
  const counters=async()=>(await owner.query(`SELECT
    (SELECT count(*) FROM dispatch_intents) intents,
    (SELECT count(*) FROM quota_windows) quotas,
    (SELECT count(*) FROM quota_debits) debits,
    (SELECT count(*) FROM provider_request_attempts) attempts,
    (SELECT count(*) FROM search_runs) runs`)).rows
  const before=await counters()
  const network=monitor()
  try {
  await new Promise(resolve=>setImmediate(resolve))
  await apiContext(ctx,async({api,auth,login,send,get,deps})=>{
    network.phase('requests')
    const missing='/'+randomUUID()
    const routes=[['get',''],['get',missing],['post',''],['patch',missing],
      ['post','/validate'],['post',missing+'/verify'],['patch',missing+'/enabled'],
      ['delete',missing],['post',missing+'/restore']]
    const rejected=async(headers,code)=>{
      for(const [method,path] of routes){
        const response=await api[method](root+path).set(headers).send(method==='get'?undefined:{}).expect(code)
        assert.doesNotMatch(response.text,/canary|csrfToken|fixture-v1-|jf_session|repository\./)
      }
    }
    await rejected({...auth,Origin:'https://canary.invalid'},403)
    for(const [method,path] of routes){
      await api[method](root+path).send(method==='get'?undefined:{}).expect(401)
      if(method!=='get')await api[method](root+path).set({Cookie:auth.Cookie,Origin:origin}).send({}).expect(403)
    }
    await send('get',missing).expect(404)
    await send('get','/invalid').expect(400)
    await send('get','?limit=51').expect(400)
    await send('get','?cursor=foo').expect(400)
    await send('post','/validate',{draft,extra:true}).expect(400)
    await send('post','/validate',{draft,examples:['x'.repeat(17000)]}).expect(413)
    const check=await send('post','/validate',{draft,examples:[
      'https://jobs.lever.co/jobs/41?canary=secret','https://jobs.lever.co.evil.com/jobs/41',
      'https://jobs.lever.co/jobs/41/private','http://127.1/jobs/41']}).expect(200)
    assert.deepEqual(check.body.data.examples.map(x=>x.reason),['ACCEPTED','SCOPE','EXCLUDED','INVALID'])
    assert.doesNotMatch(check.text,/canary|secret|lever/)
    const seedPage=await get('?includeArchived=true')
    for(const site of seedPage.items){
      const view=await get('/'+site.id)
      assert.equal(view.review.examples[0].reason,'ACCEPTED',site.key)
      assert.ok(view.review.examples.slice(-2).every(x=>x.reason!=='ACCEPTED'))
    }
    const variants=seedPage.items.find(s=>s.key==='greenhouse')
    const other=seedPage.items.find(s=>s.key==='linkedin')
    const pick=({id,searchPrefix,enabled,sortOrder})=>({id,searchPrefix,enabled,sortOrder})
    const keep=pick(variants.searchDomains[0])
    const change=searchDomains=>send('patch','/'+variants.id,{expectedRevision:seedPage.revision,
      expectedVersion:variants.version,changes:{searchDomains}})
    await change([keep,keep]).expect(400)
    await change([pick(other.searchDomains[0])]).expect(400)
    const updated=(await send('patch','/'+variants.id,{expectedRevision:seedPage.revision,
      expectedVersion:variants.version,changes:{searchDomains:[keep],
        allowedUrlScopes:variants.allowedUrlScopes.filter(scope=>scope.hostname===keep.searchPrefix)}}).expect(200)).body.data
    assert.deepEqual(updated.source.searchDomains.map(x=>x.id),[keep.id])
    const legacy=await deps.pool.query('SELECT repository.registry() AS data')
    const src=legacy.rows[0].data.sources.find(row=>row.id===variants.id)
    const prior=domains=>deps.pool.query('SELECT repository.edit_source($1,$2,$3,$4,$5,$6,$7)',
      [src.id,updated.revision,src.version,'Legacy label',false,domains,JSON.stringify(src.scopes)])
    await assert.rejects(prior(['unrelated.com']),{code:'42501'})
    await prior(src.domains)
    const renamed=await get('/'+variants.id)
    assert.equal(renamed.source.name,'Legacy label')
    assert.deepEqual(renamed.source.searchDomains,updated.source.searchDomains)
    const initial=await get('?limit=1')
    assert.equal(initial.setup.state,'empty')
    const statusView=(await api.get('/api/system/status').set(auth).expect(200)).body.data
    assert.equal(statusView.registry.eligibleCount,0)
    assert.equal(statusView.redis,'ready')
    await assert.rejects(transaction(deps.pool,c=>websiteSnapshot(c,null,2,3)),{reason:'CAPACITY'})
    const create={...draft,expectedRevision:initial.revision}
    await send('post','',{...create,enabled:true}).expect(400)
    const first=(await send('post','',create).expect(201)).body.data
    assert.equal(first.source.enabled,false)
    assert.equal(first.source.verificationStatus,'PENDING')
    await send('post','',{...create,expectedRevision:first.revision}).expect(409)
    const path='/'+first.source.id
    const expected=v=>({expectedRevision:v.revision,expectedVersion:v.source.version})
    const decision=v=>({...expected(v),decision:'VERIFIED',reference:v.review.reference,
      prefixes:v.review.prefixes.map(p=>({...p,decision:'VERIFIED'}))})
    const edit=(v,changes)=>send('patch',path,{...expected(v),changes})
    await edit(first,{}).expect(400)
    await edit(first,{name:first.source.name}).expect(400)
    await edit(first,{searchDomains:[{...draft.searchDomains[0],id:randomUUID()}]}).expect(400)
    await send('post',path+'/verify',{...decision(first),reference:'fixture-v1-'+'0'.repeat(64)}).expect(403)
    const race=async(v,a,b)=>{
      const results=await Promise.all([a,b])
      assert.deepEqual(results.map(x=>x.status).sort(),[200,409])
      const fresh=await get(path)
      assert.equal(BigInt(fresh.revision),BigInt(v.revision)+1n)
      return fresh
    }
    let current=await race(first,edit(first,{name:'A'}),edit(first,{name:'B'}))
    await send('post',path+'/verify',{...decision(first),...expected(current)}).expect(403)
    const second=await get('/'+initial.items[0].id)
    current=await race(current,edit(current,{name:'C'}),
      send('patch','/'+second.source.id,{...expected(second),changes:{name:'Other'}}))
    current=await race(current,edit(current,{name:'D'}),send('post',path+'/verify',decision(current)))
    const toggle=(v,enabled,confirmZero=false)=>send('patch',path+'/enabled',{...expected(v),enabled,confirmZero})
    const archive=v=>send('delete',path,{...expected(v),confirmed:true})
    current=await race(current,archive(current),toggle(current,true))
    if(current.source.archivedAt) current=(await send('post',path+'/restore',expected(current)).expect(200)).body.data
    if(current.source.enabled) current=(await toggle(current,false,true).expect(200)).body.data
    const bad=(await edit(current,{jobUrlPatterns:['/not-a-job/']}).expect(200)).body.data
    await send('post',path+'/verify',decision(bad)).expect(400)
    const valid=(await edit(bad,{jobUrlPatterns:draft.jobUrlPatterns}).expect(200)).body.data
    const verified=(await send('post',path+'/verify',decision(valid)).expect(200)).body.data
    const active=(await toggle(verified,true).expect(200)).body.data
    assert.equal(active.source.eligible,true)
    const snapshot=await transaction(deps.pool,c=>websiteSnapshot(c,active.revision,2,3))
    assert.equal(snapshot.sources[0].maxQueries,2)
    assert.equal(snapshot.sources[0].maxPages,3)
    assert.ok(Object.isFrozen(snapshot.sources[0].searchDomains[0]))
    assert.doesNotMatch(JSON.stringify(snapshot),/fixture-v1-/)
    await archive(active).expect(409)
    await toggle(active,false).expect(409)
    await edit(active,{excludeUrlPatterns:[]}).expect(409)
    assert.deepEqual(await get(path),active)
    const page=await get('?limit=1')
    await send('get','?limit=1&q=x&cursor='+page.nextCursor).expect(400)
    const next=await get('?limit=1&cursor='+page.nextCursor)
    assert.notEqual(page.items[0].id,next.items[0].id)
    const moved=(await edit(active,{sortOrder:-1}).expect(200)).body.data
    await send('get','?limit=1&cursor='+page.nextCursor).expect(409)
    await assert.rejects(transaction(deps.pool,c=>websiteSnapshot(c,snapshot.revision,2,3)),{reason:'STALE'})
    await owner.query('BEGIN')
    try{
      await owner.query('SELECT * FROM website_registry_state FOR UPDATE')
      await edit(moved,{name:'Waiting'}).expect(503)
    }finally{await owner.query('ROLLBACK')}
    const disabled=(await toggle(moved,false,true).expect(200)).body.data
    const archived=(await archive(disabled).expect(200)).body.data
    assert.equal((await get('?q=fixture_041')).items.length,0)
    assert.equal((await get('?includeArchived=true&q=fixture_041')).items.length,1)
    const restored=(await send('post',path+'/restore',expected(archived)).expect(200)).body.data
    assert.equal(restored.source.enabled,false)
    const lost=await deps.pool.connect()
    let attempts=0
    const simulated={connect:async()=>({release:drop=>lost.release(drop),query:async(...args)=>{
      const result=await lost.query(...args)
      if(args[0]==='COMMIT'){attempts++;throw new Error('simulated lost acknowledgement')}
      return result
    }})}
    const {writeWebsite}=await import('../../backend/src/repositories/registry.ts')
    await assert.rejects(transaction(simulated,c=>writeWebsite(c,{action:'archive',id:first.source.id,
      revision:restored.revision,version:restored.source.version,body:{},confirmZero:false})),{reason:'UNKNOWN_COMMIT'})
    assert.equal(attempts,1)
    assert.ok((await get(path)).source.archivedAt)
    const replacement=await login()
    await send('get').expect(401)
    await rejected(auth,401)
    const now=Date.now
    try {
      Date.now=()=>now()+9*3600000
      await rejected(replacement,401)
    } finally { Date.now=now }
    let status
    for(let i=0;i<121&&status!==429;i++) status=(await send('get')).status
    assert.equal(status,429)
  },network)
  } finally {await network.finish()}
  assert.deepEqual(await counters(),before)
  console.log('TEST-020 authenticated lifecycle, race matrix, snapshot, outage fences and request limits passed')
}
