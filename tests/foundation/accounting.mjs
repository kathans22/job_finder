import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { denied, row } from './entities.mjs'

const attempt = `INSERT INTO provider_request_attempts
  (operation_id,category,ordinal,attempt_cap,authorization_fence,reason,action,
   search_connection_id,mode,revision,auth_mode,qualified,stream_generation,adapter_version,
   translation_digest,key_id,credential_version)
  VALUES($1,'SEARCH',$2,3,$3,'synthetic','FETCH',$4,'web',1,$5,true,1,'mock',repeat('a',64),$6,$7)
  RETURNING id`

// Synthetic SQL clients stand in for the future API and worker. No outbound transport.
async function reserve(db, ids, ready) {
  const {op,run,a,key,scope,windowId,fence} = ids
  await db.query('BEGIN')
  try {
    await db.query("SET LOCAL lock_timeout='2s'")
    await ready()
    const claim = await db.query(`UPDATE search_runs SET provider_requests_count=provider_requests_count+1
      WHERE id=$1 AND execution_token=$2 AND status='RUNNING' AND provider_requests_count<request_cap RETURNING id`,[run,fence])
    if (!claim.rowCount) { await db.query('ROLLBACK'); return null }
    const {attempts_used: ordinal} = await row(db,`UPDATE provider_operations SET attempts_used=attempts_used+1
      WHERE id=$1 AND attempts_used<attempt_cap RETURNING attempts_used`,[op])
    await row(db,'SELECT id FROM search_provider_connections WHERE id=$1 FOR SHARE',[a.id])
    const start = performance.now()
    await row(db,'SELECT id FROM provider_quota_scopes WHERE id=$1 FOR UPDATE',[scope])
    if (process.argv.includes('--plans')) console.log('PERF-004 scope lock round trip ms',(performance.now()-start).toFixed(2))
    const hold = await db.query(`UPDATE quota_windows SET reserved=reserved+1
      WHERE id=$1 AND scope_id=$2 AND confirmed+uncertain+reserved+1<=limit_amount RETURNING id`,[windowId,scope])
    if (!hold.rowCount) { await db.query('ROLLBACK'); return null }
    await row(db,'SELECT id FROM provider_keys WHERE id=$1 AND search_connection_id=$2 FOR SHARE',[key,a.id])
    const {id} = await row(db,attempt,[op,ordinal,fence,a.id,a.auth_mode,key,1])
    await db.query('INSERT INTO quota_debits(attempt_id,window_id,amount) VALUES($1,$2,1)',[id,windowId])
    await db.query(`INSERT INTO quota_permits(window_id,attempt_id,slot,fence,lease_until)
      VALUES($1,$2,$4,$3,now()+interval '1 minute')`,[windowId,id,fence,ids.permitSlot ?? 1])
    await db.query('COMMIT')
    return id
  } catch (e) { await db.query('ROLLBACK'); throw e }
}

// Different run and operation locks force contention at the shared scope.
// Only the second race can reach the partial unique index with spare quota.
async function contention(db,peer,shared,operation) {
  const {run,query,other,scope} = shared
  const second = await row(db,`UPDATE search_runs SET status='RUNNING',execution_token=gen_random_uuid()
    WHERE profile_id=$1 AND status='PENDING' RETURNING id AS run,execution_token AS fence`,[other])
  second.query = (await row(db,`INSERT INTO search_queries
    (run_id,website_id,website_key,query_text,search_domain,strategy,query_source,generator_version)
    SELECT $1,website_id,website_key,query_text,search_domain,strategy,query_source,generator_version
    FROM search_queries WHERE id=$2 RETURNING id`,[second.run,query])).id
  for (const limit of [1,2]) {
    const windowId = (await row(db,`INSERT INTO quota_windows(scope_id,dimension,starts_at,timezone,reset_rule,limit_amount)
      VALUES ($1,'daily',now()+$2::int*interval '1 day','UTC','mock',$2) RETURNING id`,[scope,limit])).id
    const left = (await row(db,operation,[run,query,10+limit])).id
    const right = (await row(db,operation,[second.run,second.query,10+limit])).id
    const counts = async () => (await db.query(`SELECT r.provider_requests_count::int AS requests,o.attempts_used::int AS used,
      (SELECT count(*)::int FROM provider_request_attempts WHERE operation_id=o.id) AS attempts
      FROM provider_operations o JOIN search_runs r ON r.id=o.run_id WHERE o.id IN ($1,$2)
      ORDER BY o.id=$1 DESC`,[left,right])).rows
    const before = await counts()
    assert.equal(before.length,2)
    let waiting = 0
    const barrier = Promise.withResolvers()
    const ready = () => {
      if (++waiting===2) barrier.resolve()
      return barrier.promise
    }
    const results = await Promise.allSettled([
      reserve(db,{...shared,windowId,op:left},ready),
      reserve(peer,{...shared,...second,windowId,op:right,permitSlot:limit===1 ? 2 : 1},ready)
    ])
    const winners = results.filter(r=>r.status==='fulfilled' && r.value)
    assert.equal(winners.length,1)
    const winner = results.indexOf(winners[0])
    const loser = results[1-winner]
    if (limit===1) assert.deepEqual(loser,{status:'fulfilled',value:null})
    else {
      assert.equal(loser.status,'rejected')
      assert.equal(loser.reason.code,'23505')
      assert.equal(loser.reason.constraint,'one_permit')
    }
    const after = await counts()
    assert.deepEqual(after[1-winner],before[1-winner])
    assert.deepEqual(after[winner],{requests:before[winner].requests+1,used:1,attempts:1})
    assert.deepEqual(await row(db,`SELECT reserved,
      (SELECT count(*)::int FROM quota_debits WHERE window_id=$1) AS debits,
      (SELECT count(*)::int FROM quota_permits WHERE window_id=$1) AS permits
      FROM quota_windows WHERE id=$1`,[windowId]),{reserved:'1',debits:1,permits:1})
  }
  console.log('TEST-088 independent run owners, last unit with spare permits and last permit with spare quota passed')
}

export async function accounting(db,peer,ids) {
  const {profile,run,old,query,hit,a,b,key,otherKey,keyless,modelKey} = ids
  const {execution_token:fence} = await row(db,'SELECT execution_token FROM search_runs WHERE id=$1',[run])
  const operation = `INSERT INTO provider_operations(category,run_id,query_id,slot,strategy,attempt_cap)
    VALUES ('SEARCH',$1,$2,$3,'broad',3) RETURNING id`
  const op = (await row(db,operation,[run,query,1])).id
  const op2 = (await row(db,operation,[run,query,2])).id
  await denied(db,operation,[run,query,1],'23505')
  await denied(db,'UPDATE provider_operations SET slot=1 WHERE id=$1',[op2])
  assert.equal((await row(db,'SELECT slot FROM provider_operations WHERE id=$1',[op2])).slot,2)
  await denied(db,operation,[old,query,3],'23503')
  const scope = (await row(db,`INSERT INTO provider_quota_scopes
    (billing_owner,product,unit,dimension,group_ref,reset_kind) VALUES($1,'mock','unit','daily',gen_random_uuid(),'PERIODIC') RETURNING id`,[a.billing_owner])).id
  await db.query('INSERT INTO key_scopes VALUES ($1,$2,$3)',[a.billing_owner,scope,key])
  await denied(db,'INSERT INTO key_scopes VALUES ($1,$2,$3)',[b.billing_owner,scope,otherKey],'23503')
  const windowId = (await row(db,`INSERT INTO quota_windows(scope_id,dimension,starts_at,timezone,reset_rule,limit_amount)
    VALUES ($1,'daily',now(),'UTC','mock',1) RETURNING id`,[scope])).id
  await denied(db,attempt,[op,1,fence,a.id,a.auth_mode,otherKey,1],'23503')
  await denied(db,attempt,[op,1,fence,a.id,a.auth_mode,modelKey,1],'23503')
  await denied(db,attempt,[op,1,fence,a.id,a.auth_mode,null,null])
  await denied(db,attempt,[op,1,fence,a.id,a.auth_mode,key,null],'23503')
  const shared = {...ids,fence,scope,windowId}
  assert.equal(await reserve(db,{...shared,op,fence:randomUUID()},async()=>{}),null)
  let arrived = 0
  const barrier = Promise.withResolvers()
  const ready = () => {
    if (++arrived===2) barrier.resolve()
    return barrier.promise
  }
  const results = await Promise.all([reserve(db,{...shared,op},ready),reserve(peer,{...shared,op:op2},ready)])
  assert.equal(results.filter(Boolean).length,1)
  const winner = results.find(Boolean)
  const wonOp = results[0] ? op : op2
  const loser = results[0] ? op2 : op
  const totals = await row(db,`SELECT provider_requests_count::int AS requests,
    (SELECT count(*)::int FROM quota_debits) AS debits, (SELECT count(*)::int FROM quota_permits) AS permits,
    (SELECT count(*)::int FROM provider_request_attempts) AS attempts,
    (SELECT attempts_used::int FROM provider_operations WHERE id=$2) AS loser
    FROM search_runs WHERE id=$1`,[run,loser])
  assert.deepEqual(totals,{requests:1,debits:1,permits:1,attempts:1,loser:0})
  await denied(db,attempt,[wonOp,1,fence,a.id,a.auth_mode,key,1],'23505')
  await denied(db,attempt,[wonOp,2,fence,keyless.id,keyless.auth_mode,null,null])
  await denied(db,'INSERT INTO quota_debits(attempt_id,window_id,amount) VALUES($1,$2,1)',[winner,windowId],'23505')
  await denied(db,'UPDATE quota_windows SET reserved=2 WHERE id=$1',[windowId])
  assert.equal((await db.query('UPDATE quota_permits SET released_at=now() WHERE attempt_id=$1 AND fence=$2',[winner,randomUUID()])).rowCount,0)
  await db.query(`UPDATE provider_request_attempts SET state='DISPATCHED',dispatched_at=now() WHERE id=$1 AND authorization_fence=$2`,[winner,fence])
  await db.query(`UPDATE provider_request_attempts SET state='UNKNOWN' WHERE id=$1`,[winner])
  await db.query(`WITH moved AS (UPDATE quota_debits SET state='UNCERTAIN',evidence_version=1
    WHERE attempt_id=$1 AND state='RESERVED' RETURNING window_id,amount)
    UPDATE quota_windows w SET reserved=reserved-m.amount,uncertain=uncertain+m.amount FROM moved m WHERE w.id=m.window_id`,[winner])
  assert.equal(await reserve(db,{...shared,op:loser},async()=>{}),null)
  const settle = `WITH settled AS (UPDATE quota_debits SET state='CONFIRMED',actual=1,evidence_version=2,receipt_ref=$2
    WHERE attempt_id=$1 AND state='UNCERTAIN' AND evidence_version=1 RETURNING window_id,amount)
    UPDATE quota_windows w SET confirmed=confirmed+s.amount,uncertain=uncertain-s.amount FROM settled s WHERE w.id=s.window_id`
  const receipt = randomUUID()
  const writes = await Promise.all([db.query(settle,[winner,receipt]),peer.query(settle,[winner,receipt])])
  assert.equal(writes[0].rowCount+writes[1].rowCount,1)
  await denied(db,'UPDATE quota_debits SET evidence_version=3 WHERE attempt_id=$1',[winner])
  assert.deepEqual(await row(db,'SELECT confirmed,reserved,uncertain FROM quota_windows WHERE id=$1',[windowId]),
    {confirmed:'1',reserved:'0',uncertain:'0'})
  const permit = 'UPDATE quota_permits SET released_at=now() WHERE attempt_id=$1 AND fence=$2 AND released_at IS NULL'
  assert.equal((await db.query(permit,[winner,fence])).rowCount,1)
  assert.equal((await db.query(permit,[winner,fence])).rowCount,0)
  await db.query(attempt,[loser,1,fence,keyless.id,keyless.auth_mode,null,null])
  const batch = `INSERT INTO search_page_checkpoints(operation_id,run_id,stream_generation,batch_key,attempt_id,completed)
    VALUES($1,$2,1,$3,$4,true) RETURNING id`
  const checkpoint = (await row(db,batch,[wonOp,run,'a'.repeat(64),winner])).id
  await denied(db,batch,[wonOp,run,'b'.repeat(64),winner],'23505')
  const observation = 'INSERT INTO query_url_hits(checkpoint_id,run_id,attempt_id,discovered_url_id) VALUES($1,$2,$3,$4)'
  await db.query(observation,[checkpoint,run,winner,hit])
  await denied(db,observation,[checkpoint,run,winner,hit],'23505')
  console.log('TEST-088 competing holds, rollback, fenced permit, unknown liability and single settlement passed')
  await denied(db,'UPDATE provider_request_attempts SET key_id=$1 WHERE id=$2',[otherKey,winner])
  await denied(db,'UPDATE provider_request_attempts SET revision=2 WHERE id=$1',[winner])
  await contention(db,peer,shared,operation)
  await delivery(db,profile,old,run)
  return {scope,wonOp}
}

async function delivery(db,profile,old,run) {
  const schedule = (await row(db,`INSERT INTO scheduler_settings(profile_id,run_time,timezone)
    VALUES($1,'09:00','Asia/Kolkata') RETURNING id`,[profile])).id
  const occurrence = `INSERT INTO schedule_occurrences VALUES($1,$2,'2026-01-01 03:30Z','2026-01-01','09:00','Asia/Kolkata',1,'SKIPPED_ACTIVE',null)`
  await db.query(occurrence,[profile,schedule])
  await denied(db,occurrence,[profile,schedule],'23505')
  const book = (await row(db,`INSERT INTO workbooks(run_id,filename,storage_backend,size_bytes,sheet_count,total_urls,sha256,status)
    VALUES($1,'fixture.xlsx','postgres',3,1,0,repeat('c',64),'VERIFIED') RETURNING id`,[old])).id
  await db.query('INSERT INTO workbook_blobs(workbook_id,content) VALUES($1,$2)',[book,Buffer.alloc(3)])
  await db.query(`UPDATE profiles SET recipient='mock@example.invalid',confirmed_recipient='mock@example.invalid',
    recipient_confirmed_at=now() WHERE id=$1`,[profile])
  const mail = `INSERT INTO email_deliveries(run_id,workbook_id,artifact_checksum,to_email,recipient_confirmed_at,delivery_key)
    SELECT $1,$2,repeat('c',64),confirmed_recipient,recipient_confirmed_at,$3 FROM profiles WHERE id=$4 RETURNING id`
  const key = randomUUID()
  await denied(db,mail,[run,book,key,profile])
  const {id} = await row(db,mail,[old,book,key,profile])
  await denied(db,mail,[old,book,key,profile],'23505')
  const dispatch = "INSERT INTO dispatch_intents(logical_job_id,generation,kind,delivery_id,available_at) VALUES($1,1,'DELIVERY',$2,now())"
  await db.query(dispatch,[key,id])
  await denied(db,dispatch,[key,id],'23505')
  await db.query("UPDATE email_deliveries SET status='UNKNOWN' WHERE id=$1",[id])
  await denied(db,"UPDATE email_deliveries SET status='SENDING' WHERE id=$1",[id])
  console.log('TEST-016 schedule, outbox, verified artifact, delivery and duplicate rejection passed')
}
