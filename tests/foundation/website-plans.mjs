import assert from 'node:assert/strict'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { apiContext, draft } from './website-api.mjs'
import { lockWebsites, readWebsiteRows, writeWebsite } from '../../backend/src/repositories/registry.ts'
import { transaction } from '../../backend/src/db/transaction.ts'
import { validateExamples } from '../../backend/src/services/websiteEvidence.ts'

const round = n=>Number(n.toFixed(2))
function percentiles(values){
  const sorted=values.toSorted((a,b)=>a-b)
  return [50,95,99].map(q=>round(sorted[Math.ceil(values.length*q/100)-1]))
}

async function bench(label,call,clients=5) {
  const start=performance.now()
  await call()
  const cold=round(performance.now()-start)
  const delay=monitorEventLoopDelay({resolution:10})
  delay.enable()
  const cpu=process.cpuUsage()
  const times=[],groups=[]
  let duration=0,peak=process.memoryUsage().rss
  for(let g=0;g<3;g++){
    const begin=performance.now()
    const samples=[]
    for(let i=0;i<30;i+=clients){
      await Promise.all(Array.from({length:clients},async()=>{
        const t=performance.now()
        await call()
        samples.push(performance.now()-t)
      }))
      peak=Math.max(peak,process.memoryUsage().rss)
      await new Promise(resolve=>setImmediate(resolve))
    }
    duration+=performance.now()-begin
    groups.push(percentiles(samples))
    times.push(...samples)
  }
  delay.disable()
  console.log('PERF-004 website',label,JSON.stringify({clients,cold,groups,ms:percentiles(times),
    rate:round(90000/duration),errors:0,cpu:process.cpuUsage(cpu),peak,loop:[95,99].map(q=>round(delay.percentile(q)/1e6))}))
}

export async function websitePlans(ctx){
  let id
  await apiContext(ctx,async({deps})=>{
    const pool=deps.pool
    for(let i=0;i<36;i++){
      id=await transaction(pool,async c=>{
        const revision=await lockWebsites(c,null,false)
        return writeWebsite(c,{action:'create',id:null,revision,version:null,
          body:{...draft,key:'bench_'+i,searchDomains:[{...draft.searchDomains[0],searchPrefix:'jobs.lever.co/jobs'}]},
          confirmZero:false})
      })
    }
    const acquire=[]
    await bench('db',async()=>{
      const t=performance.now()
      const c=await pool.connect()
      acquire.push(performance.now()-t)
      try{assert.equal((await readWebsiteRows(c,{take:50})).items.length,50)}
      finally{c.release()}
    })
    console.log('PERF-004 website pool ms',percentiles(acquire))
    const plan=await pool.query("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT repository.website_read(NULL,'{}',NULL,NULL,50)")
    const node=plan.rows[0]['QUERY PLAN'][0].Plan
    console.log('PERF-004 website plan',node['Node Type'],node['Actual Total Time'],node['Shared Hit Blocks'],node['Shared Read Blocks'])
    await ctx.owner.query('BEGIN')
    const w=await ctx.owner.query(`EXPLAIN (ANALYZE,BUFFERS,WAL,FORMAT JSON)
      UPDATE website_sources SET name=name WHERE id=$1`,[id])
    await ctx.owner.query('ROLLBACK')
    const write=w.rows[0]['QUERY PLAN'][0].Plan
    console.log('PERF-004 website update',write.Plans[0]['Node Type'],write['Shared Hit Blocks'],write['WAL Bytes'])
    const waits=[]
    for(let batch=0;batch<18;batch++){
      const view=await readWebsiteRows(pool,{id})
      const race=await Promise.allSettled(Array.from({length:5},()=>transaction(pool,async c=>{
        const start=performance.now()
        try{await lockWebsites(c,view.revision,true)}
        finally{waits.push(performance.now()-start)}
        return writeWebsite(c,{action:'enabled',id,version:view.items[0].version,
          revision:view.revision,body:{enabled:!view.items[0].enabled},confirmZero:false})
      })))
      assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
      assert.equal(race.filter(r=>r.reason?.reason==='STALE').length,4)
    }
    console.log('PERF-004 website lock ms',percentiles(waits),'18 commits, 72 stale')
  })
  await apiContext(ctx,async({get})=>{
    await bench('list',async()=>assert.equal((await get('?limit=50')).items.length,50))
  })
  await apiContext(ctx,async({get})=>{
    await bench('detail',async()=>assert.equal((await get('/'+id)).source.id,id))
  })
  const hostile={draft:{...draft,jobUrlPatterns:Array.from({length:8},(_,i)=>'/jobs/'+i+'|'+'x'.repeat(230))},
    examples:Array(5).fill('https://jobs.lever.co/jobs/'+'y'.repeat(2000))}
  await bench('policy',()=>assert.ok(validateExamples(hostile).examples.every(v=>v.reason==='PATTERN')),1)
}
