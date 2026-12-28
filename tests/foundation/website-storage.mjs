import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'

export async function websitePermissions(reader){
  const routines=await reader.query(`SELECT p.proname,p.prosecdef,p.proconfig,
    pg_get_userbyid(p.proowner) AS owner,has_function_privilege(p.oid,'EXECUTE') AS allowed,
    EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee=0 AND privilege_type='EXECUTE') AS exposed FROM pg_proc p
    WHERE p.pronamespace='repository'::regnamespace`)
  const helpers=['website_data','website_review','website_eligible']
  const additions=[...helpers,'website_read','website_lock','website_write']
  const names=new Set(routines.rows.map(r=>r.proname))
  assert.equal(names.size,28)
  assert.equal(routines.rowCount,28)
  for(const name of additions)assert.ok(names.has(name))
  for(const fn of routines.rows){
    assert.equal(fn.owner,'job_repository_owner')
    assert.equal(fn.exposed,false)
    assert.equal(fn.prosecdef,!helpers.includes(fn.proname))
    assert.equal(fn.allowed,![...helpers,'lease','owner'].includes(fn.proname))
    const restricted=additions.includes(fn.proname)||fn.proname==='edit_source'
    assert.equal(fn.proconfig[0].replaceAll(' ',''),restricted?
      'search_path=pg_catalog,pg_temp':'search_path=pg_catalog,public,pg_temp')
  }
}

export async function websiteStorage({ owner, reader, runtimeUrl }) {
  const peer = new Client({connectionString:runtimeUrl, statement_timeout:5000})
  await peer.connect()
  const query = async (c,sql,args=[]) => (await c.query(sql,args)).rows[0].v
  const read = (client=reader, id=null, filters={}, tuple=null, take=51) =>
    query(client,'SELECT repository.website_read($1,$2,$3,$4,$5) v',
      [id,filters,tuple?.sortOrder??null,tuple?.id??null,take])
  const write = (c,action,view,body={},confirm=false) => query(c,
    'SELECT repository.website_write($1,$2,$3,$4,$5,$6) v',
    [action,view.items[0]?.id??null,view.revision,view.items[0]?.version??null,body,confirm])
  const prefix = searchPrefix => ({searchPrefix,enabled:true,sortOrder:1})
  const draft = {
    key:'fixture_040',name:'Sample board',sortOrder:42,
    searchDomains:[prefix('boards.greenhouse.io'),prefix('job-boards.greenhouse.io')],
    allowedUrlScopes:[{hostname:'boards.greenhouse.io',pathPrefix:'/jobs',allowSubdomains:false}],
    jobUrlPatterns:['/jobs/[0-9]+'],excludeUrlPatterns:[],preservedQueryParams:['id'],
    removableQueryParams:[],maxQueries:null,maxPages:2
  }
  try {
    await assert.rejects(reader.query('UPDATE website_sources SET enabled=true'),{code:'42501'})
    await assert.rejects(reader.query('SELECT repository.website_data(NULL)'),{code:'42501'})
    await reader.query('CREATE TEMP TABLE website_sources(id uuid)')
    const state=await read(reader,null,{includeArchived:'true'})
    assert.equal(state.items.length,15)
    const id=await write(reader,'create',{revision:state.revision,items:[]},draft)
    const row=()=>read(reader,id)
    const created=await row()
    const source=created.items[0]
    assert.equal(source.version,1)
    assert.equal(source.verificationStatus,'PENDING')
    assert.equal(source.enabled,false)
    assert.equal(source.eligible,false)
    assert.equal(BigInt(created.revision),BigInt(state.revision)+1n)
    assert.deepEqual(await read(peer,id),created)
    const review={decision:'VERIFIED',reference:created.binding.reference,
      prefixes:created.binding.prefixes.map(d=>({...d,decision:'VERIFIED'}))}
    await assert.rejects(write(reader,'verify',created,{...review,reference:'fixture-v1-'+'a'.repeat(64)}),{code:'42501'})
    const reused=structuredClone(review)
    reused.prefixes[0].reference=reused.prefixes[1].reference
    await assert.rejects(write(reader,'verify',created,reused),{code:'42501'})
    const wrong=structuredClone(review)
    wrong.prefixes[1].id=randomUUID()
    await assert.rejects(write(reader,'verify',created,wrong),{code:'42501'})
    assert.deepEqual(await row(),created)
    await write(reader,'verify',created,review)
    const verified=await row()
    assert.equal(verified.items[0].enabled,false)
    await assert.rejects(write(reader,'verify',created,review),{code:'JF001'})
    await assert.rejects(write(reader,'verify',verified,review),{code:'42501'})
    await write(reader,'enabled',verified,{enabled:true})
    const active=await row()
    assert.equal(active.items[0].eligible,true)
    const rename=(c,name)=>write(c,'edit',active,{...active.items[0],name})
    const race=await Promise.allSettled([rename(reader,'First'),rename(peer,'Second')])
    assert.equal(race.filter(x=>x.status==='fulfilled').length,1)
    assert.equal(race.find(x=>x.status==='rejected').reason.code,'JF001')
    const renamed=await row()
    const live=renamed.items[0]
    assert.deepEqual(live.searchDomains,active.items[0].searchDomains)
    assert.equal(live.verifiedAt,active.items[0].verifiedAt)
    assert.equal(live.enabled,true)
    assert.equal(live.version,active.items[0].version+1)
    assert.equal(BigInt(renamed.revision),BigInt(active.revision)+1n)
    const collision={...live,name:'Never committed',searchDomains:[...live.searchDomains,prefix(live.searchDomains[0].searchPrefix)]}
    await assert.rejects(write(reader,'edit',renamed,collision),{code:'23505'})
    assert.deepEqual(await row(),renamed)
    await owner.query(`CREATE FUNCTION fixture_child_abort() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE check_violation; END $$;
      CREATE TRIGGER reject_child BEFORE UPDATE ON website_search_domains
      FOR EACH ROW EXECUTE FUNCTION fixture_child_abort()`)
    try {
      const invalid=structuredClone(live)
      invalid.allowedUrlScopes[0].pathPrefix='/uncommitted'
      await assert.rejects(write(reader,'edit',renamed,invalid,true),{code:'23514'})
      assert.deepEqual(await row(),renamed)
    } finally {
      await owner.query('DROP TRIGGER reject_child ON website_search_domains; DROP FUNCTION fixture_child_abort()')
    }
    if(renamed.eligibleCount===1) {
      await assert.rejects(write(reader,'archive',renamed),{code:'JF001'})
      assert.deepEqual(await row(),renamed)
    }
    const changed=structuredClone(live)
    changed.searchDomains[0].searchPrefix+='/'+'careers'
    await write(reader,'edit',renamed,changed,true)
    const reset=await row()
    assert.equal(reset.items[0].verificationStatus,'PENDING')
    assert.equal(reset.items[0].verificationEvidence,null)
    const byId=new Map(reset.items[0].searchDomains.map(d=>[d.id,d]))
    assert.equal(byId.get(live.searchDomains[0].id).verificationStatus,'PENDING')
    assert.equal(byId.get(live.searchDomains[1].id).verificationStatus,'VERIFIED')
    await write(reader,'edit',reset,{...reset.items[0],jobUrlPatterns:['/careers/']})
    const changedRules=await row()
    assert.ok(changedRules.items[0].searchDomains.every(d=>d.verificationEvidence===null))
    await write(reader,'archive',changedRules)
    const archived=await row()
    assert.ok(archived.items[0].archivedAt)
    assert.equal(archived.items[0].enabled,false)
    assert.equal((await read(peer,null,{q:draft.key})).items.length,0)
    await assert.rejects(write(peer,'create',{revision:archived.revision,items:[]},draft),{code:'23505'})
    await write(reader,'restore',archived)
    const restored=await row()
    assert.equal(restored.items[0].enabled,false)
    assert.equal(restored.items[0].archivedAt,null)
    assert.equal(restored.items[0].key,draft.key)
    assert.equal(restored.items[0].id,id)
    const extra=structuredClone(restored.items[0])
    extra.allowedUrlScopes.push({...draft.allowedUrlScopes[0],hostname:'job-boards.greenhouse.io'})
    await write(reader,'edit',restored,extra)
    for(const reverse of [false,true]) {
      const view=await row()
      const swap=structuredClone(view.items[0])
      for(const [list,field] of [[swap.searchDomains,'searchPrefix'],[swap.allowedUrlScopes,'hostname']]) {
        const tmp=list[0][field]
        list[0][field]=list[1][field]
        list[1][field]=tmp
        if(reverse) list.reverse()
      }
      await write(peer,'edit',view,swap)
      const result=(await row()).items[0]
      for(const list of ['searchDomains','allowedUrlScopes']) {
        for(const child of swap[list]) assert.deepEqual(result[list].find(d=>d.id===child.id),child)
      }
    }
    const first=await read(peer,null,{},null,2)
    const next=await read(peer,null,{},first.items[1],2)
    assert.equal(new Set([...first.items,...next.items].map(s=>s.id)).size,4)
    console.log('TEST-020 storage grants, verify, rollback, concurrent edits, invalidation, archive and keyset passed')
  } finally {await peer.end()}
}
