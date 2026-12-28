import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

export async function row(db, sql, args = []) {
  const {rows} = await db.query(sql, args)
  assert.equal(rows.length, 1, 'expected one fixture result')
  return rows[0]
}

export async function denied(db, sql, args, code = '23514') {
  await assert.rejects(db.query(sql, args), {code})
}

export async function entities(db, peer, replay) {
  const seeds = async () => (await db.query(`
    SELECT id,key,enabled,verification_status,job_url_patterns,preserved_query_params
    FROM website_sources ORDER BY sort_order`)).rows
  const original = await seeds()
  assert.equal(original.length, 15)
  assert.equal(original.filter(s => s.enabled).length, 11)
  assert.ok(original.every(s => s.verification_status === 'PENDING'))
  assert.deepEqual(original[1].preserved_query_params,['jk'])
  assert.deepEqual(original[2].preserved_query_params,['jl'])
  assert.ok(original[3].job_url_patterns[0].includes('(boards|job-boards)'))
  const counts = async () => row(db, `SELECT
    (SELECT count(*)::int FROM website_search_domains WHERE verification_status='PENDING') AS prefixes,
    (SELECT count(*)::int FROM website_url_scopes WHERE allow_subdomains) AS scopes`)
  assert.deepEqual(await counts(), {prefixes:16,scopes:17})
  const site = await row(db,"SELECT id,key FROM website_sources WHERE key='indeed'")
  await denied(db, "UPDATE website_sources SET key='changed' WHERE id=$1",[site.id])
  await db.query('BEGIN')
  await db.query('SELECT revision FROM website_registry_state FOR UPDATE')
  await db.query("UPDATE website_sources SET enabled=false,archived_at=now(),version=version+1 WHERE key='lever'")
  await db.query("UPDATE website_sources SET name='Edited',version=version+1 WHERE id=$1",[site.id])
  await db.query("DELETE FROM website_search_domains WHERE search_prefix='boards.greenhouse.io'")
  await db.query('UPDATE website_registry_state SET revision=revision+1')
  await db.query('COMMIT')
  replay()
  await db.query(readFileSync('backend/migrations/003_registry_seed.sql','utf8'))
  assert.deepEqual(await counts(), {prefixes:15,scopes:17})
  assert.deepEqual((await seeds()).map(s=>s.id),original.map(s=>s.id))
  assert.equal((await row(db,"SELECT name FROM website_sources WHERE id=$1",[site.id])).name,'Edited')
  assert.equal((await row(db,"SELECT enabled OR archived_at IS NULL AS restored FROM website_sources WHERE key='lever'")).restored,false)
  assert.equal((await row(db,'SELECT revision FROM website_registry_state')).revision,'2')
  const profile = (await row(db,'INSERT INTO profiles DEFAULT VALUES RETURNING id')).id
  const other = (await row(db,'INSERT INTO profiles(active) VALUES (false) RETURNING id')).id
  await denied(db,'UPDATE profiles SET min_experience=5,max_experience=1 WHERE id=$1',[profile])
  const resume = `INSERT INTO resumes(profile_id,original_filename,mime_type,size_bytes,sha256,is_active)
    VALUES($1,'synthetic.pdf','application/pdf',123,repeat('a',64),true)`
  await db.query(resume,[profile])
  await denied(db,resume,[profile],'23505')
  await denied(db,'UPDATE resumes SET profile_id=$1',[other])
  await db.query('DELETE FROM resumes WHERE profile_id=$1',[profile])
  const insert = `INSERT INTO search_runs(profile_id,trigger,status,config_snapshot,intent_version,intent_hash,source_revision)
    VALUES ($1,'MANUAL',$2,'{}',1,repeat('b',64),2) RETURNING id`
  const race = await Promise.allSettled([db.query(insert,[profile,'PENDING']),peer.query(insert,[profile,'RUNNING'])])
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(race.find(r=>r.status==='rejected').reason.code,'23505')
  const old = race.find(r=>r.status==='fulfilled').value.rows[0].id
  await db.query("UPDATE search_runs SET status='COMPLETED' WHERE id=$1",[old])
  const run = (await row(db,insert,[profile,'RUNNING'])).id
  const foreign = (await row(db,insert,[other,'PENDING'])).id
  await denied(db,'UPDATE search_runs SET parent_run_id=$1 WHERE id=$2',[foreign,run],'23503')
  await denied(db,"UPDATE search_runs SET config_snapshot=jsonb_build_object('changed',true) WHERE id=$1",[run])
  await denied(db,'UPDATE search_runs SET provider_requests_count=301 WHERE id=$1',[run])
  const query = (await row(db,`INSERT INTO search_queries
    (run_id,website_id,website_key,query_text,search_domain,strategy,query_source,generator_version)
    VALUES ($1,$2,'indeed','synthetic','indeed.com','broad','DETERMINISTIC','1') RETURNING id`,[run,site.id])).id
  const discover = `INSERT INTO discovered_urls(profile_id,first_seen_run_id,website_id,website_key,normalized_url)
    VALUES($1,$2,$3,$4,'https://example.invalid/1') RETURNING id,first_seen_at`
  await denied(db,discover,[profile,foreign,site.id,site.key],'23503')
  await denied(db,discover,[profile,run,site.id,'lever'],'23503')
  const hit = await row(db,discover,[profile,run,site.id,site.key])
  await denied(db,discover,[profile,run,site.id,site.key],'23505')
  await denied(db,'UPDATE discovered_urls SET first_seen_at=first_seen_at-interval \'1 day\' WHERE id=$1',[hit.id])
  await db.query('UPDATE discovered_urls SET last_seen_at=clock_timestamp(),times_seen=2 WHERE id=$1',[hit.id])
  assert.deepEqual((await row(db,'SELECT first_discovered_at FROM discovery_times WHERE id=$1',[hit.id])).first_discovered_at,hit.first_seen_at)
  const membership = 'INSERT INTO run_url_hits VALUES($1,$2,$3,true)'
  await denied(db,membership,[other,foreign,hit.id],'23503')
  await db.query(membership,[profile,run,hit.id])
  await denied(db,membership,[profile,run,hit.id],'23505')
  await db.query('UPDATE search_runs SET execution_token=$1 WHERE id=$2',[randomUUID(),run])
  console.log('TEST-015 entities, ownership, active slot, discovery alias and insert-only seed replay passed')
  return {profile,other,run,old,query,site,hit:hit.id}
}
