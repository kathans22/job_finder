import assert from 'node:assert/strict'
import { Pool } from 'pg'
import { row } from './entities.mjs'

function summary(values) {
  const sorted = [...values].sort((a,b)=>a-b)
  return [0.5,0.95,0.99].map(p=>Number(sorted[Math.ceil(p*sorted.length)-1].toFixed(3)))
}

async function measure(pool,name,sql,args,expected) {
  const { Plan:plan } = (await pool.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '+sql,args)).rows[0]['QUERY PLAN'][0]
  const nodes = node => [node['Index Name'] ?? node['Node Type'],...(node.Plans ?? []).flatMap(nodes)]
  assert.equal(plan['Actual Rows'],expected)
  const elapsed = [], waits = []
  const start = performance.now()
  for (let group=0;group<3;group++) {
    for (let i=0;i<30;i++) {
      const begin = performance.now()
      const connection = await pool.connect()
      try {
        waits.push(performance.now()-begin)
        const result = await connection.query(sql,args)
        assert.equal(result.rowCount,expected)
      } finally { connection.release() }
      elapsed.push(performance.now()-begin)
    }
  }
  console.log('PERF-004',name,JSON.stringify({nodes:nodes(plan),rows:[plan['Plan Rows'],expected],
    buffers:[plan['Shared Hit Blocks'],plan['Shared Read Blocks'],plan['Local Hit Blocks']],
    ms:summary(elapsed),acquire:summary(waits),perSecond:Math.round(90000/(performance.now()-start))}))
}

// Opt-in, synthetic, disposable. Never print DSNs, bind values or plan expressions.
export async function plans(connectionString,{profile,site,scope,wonOp}) {
  const pool = new Pool({connectionString,max:4,connectionTimeoutMillis:2000,statement_timeout:2000})
  const cold = performance.now()
  let db = await pool.connect()
  console.log('PERF-004 cold connect ms',Math.round(performance.now()-cold))
  const start = performance.now()
  const cpu = process.cpuUsage()
  try {
    assert.equal((await row(db,'SELECT current_database() AS name')).name,'job_finder_test')
    await db.query("SET lock_timeout='2s'")
    const runs = await db.query(`INSERT INTO search_runs
      (profile_id,trigger,status,config_snapshot,intent_version,intent_hash,source_revision,started_at)
      SELECT $1,'MANUAL','COMPLETED','{}',1,repeat('b',64),2,now()-i*interval '1 minute'
      FROM generate_series(1,10000) i RETURNING id`,[profile])
    const sample = runs.rows.slice(0,5).map(r=>r.id)
    for (let i=0;i<100000;i+=500) {
      const batch = await db.query(`WITH urls AS (
        INSERT INTO discovered_urls(profile_id,first_seen_run_id,website_id,website_key,normalized_url,times_seen)
        SELECT $1,$2,$3,$4,'https://example.invalid/growth/'||g,5 FROM generate_series($5::int,$6::int) g
        RETURNING id,profile_id,first_seen_run_id
      ) INSERT INTO run_url_hits
        SELECT profile_id,r,id,r=first_seen_run_id FROM urls CROSS JOIN unnest($7::uuid[]) r`,
      [profile,sample[0],site.id,site.key,i,i+499,sample])
      assert.equal(batch.rowCount,2500)
    }
    const writeMs = Math.round(performance.now()-start)
    await db.query('ANALYZE search_runs,discovered_urls,run_url_hits,search_provider_connections,quota_windows,search_page_checkpoints')
    const sizes = await row(db,`SELECT pg_relation_size('run_history') AS history,
      pg_indexes_size('discovered_urls') AS urls,pg_indexes_size('run_url_hits') AS hits,
      pg_total_relation_size('discovered_urls')+pg_total_relation_size('run_url_hits') AS total`)
    console.log('PERF-004 growth',JSON.stringify({writeMs,sizes}))
    await db.query('CREATE UNLOGGED TABLE fixture_only.history_sample AS SELECT profile_id,started_at,id FROM search_runs')
    await db.query('ALTER TABLE fixture_only.history_sample SET SCHEMA public')
    await db.query('ANALYZE history_sample')
    const order = ' WHERE profile_id=$1 ORDER BY started_at DESC,id DESC LIMIT 50'
    const history = 'SELECT started_at,id FROM history_sample'+order
    // Only the disposable fixture database contains the comparison table.
    db.release()
    db = null
    const read = async (name,sql,args,expected) => measure(pool,name,sql,args,expected)
    await read('baseline',history,[profile],50)
    await pool.query('CREATE INDEX sample_order ON history_sample(profile_id,started_at DESC,id DESC)')
    await read('indexed',history,[profile],50)
    await read('history','SELECT started_at,id FROM search_runs'+order,[profile],50)
    await read('active',"SELECT id FROM search_runs WHERE profile_id=$1 AND status IN ('PENDING','RUNNING')",[profile],1)
    await read('eligibility',`SELECT id FROM search_provider_connections WHERE enabled AND archived_at IS NULL
      AND destination_approved AND evidence_state='VERIFIED' AND expires_at>now() ORDER BY priority,id LIMIT 10`,[],0)
    await read('scope',`SELECT id FROM quota_windows WHERE scope_id=$1 AND dimension='daily'
      AND starts_at<=now() ORDER BY starts_at DESC LIMIT 1`,[scope],1)
    await read('stream',`SELECT id FROM search_page_checkpoints WHERE operation_id=$1
      AND stream_generation=1 AND batch_key=repeat('a',64)`,[wonOp],1)
    await read('url','SELECT id FROM discovered_urls WHERE profile_id=$1 AND normalized_url=$2',
      [profile,'https://example.invalid/growth/50000'],1)
    console.log('PERF-004 process',JSON.stringify({cpu:process.cpuUsage(cpu),rss:process.memoryUsage().rss}))
  } finally {
    if (db) db.release()
    await pool.end()
  }
}
