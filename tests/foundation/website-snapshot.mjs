import assert from 'node:assert/strict'
import { Client } from 'pg'
import { setTimeout as wait } from 'node:timers/promises'
import { lockWebsites, readWebsiteRows, writeWebsite } from '../../backend/src/repositories/registry.ts'

// Rehearse the approval lock using an isolated draft. Only the fixture administrator
// writes search_runs here. No synthetic run is enrolled in the worker.
export async function websiteSnapshotCases({ owner, reader, runtimeUrl }) {
  const peer = new Client({connectionString:runtimeUrl, statement_timeout:5000})
  await peer.connect()
  try {
    const page = await readWebsiteRows(reader,{filters:{q:'fixture_040'}})
    const [source] = page.items
    assert.equal(source.key,'fixture_040')
    assert.equal(source.enabled,false)
    assert.equal(source.eligible,false)
    const detail = await readWebsiteRows(reader,{id:source.id})
    const action = (client,kind,record,body) => writeWebsite(client,{
      action:kind, id:record.items[0].id, revision:record.revision,
      version:record.items[0].version, body, confirmZero:false
    })
    const review = {decision:'VERIFIED',reference:detail.binding.reference,
      prefixes:detail.binding.prefixes.map(d=>({...d,decision:'VERIFIED'}))}
    await action(reader,'verify',detail,review)
    const verified = await readWebsiteRows(peer,{id:source.id})
    await action(peer,'enabled',verified,{enabled:true})
    const current = await readWebsiteRows(reader,{id:source.id})
    assert.equal(current.items[0].eligible,true)
    const empty=await readWebsiteRows(reader,{filters:{q:'definitely-no-matches-040'}})
    assert.equal(empty.items.length,0)
    assert.equal(empty.eligibleCount,current.eligibleCount)
    const legacy=await readWebsiteRows(peer,{filters:{q:'linkedin'}})
    assert.equal(legacy.revision,current.revision)
    const before = await owner.query('SELECT count(*) AS n FROM dispatch_intents')
    const {rows:[{pid}]} = await peer.query('SELECT pg_backend_pid() pid')
    await reader.query('BEGIN')
    let pending
    try {
      assert.equal(await lockWebsites(reader,current.revision,false),current.revision)
      const capture=await readWebsiteRows(reader,{filters:{eligible:'true'}})
      assert.ok(capture.items.some(s=>s.id===source.id))
      const payload={revision:capture.revision, names:capture.items.map(s=>({id:s.id,key:s.key,name:s.name}))}
      const saved=await owner.query(`INSERT INTO search_runs(profile_id,trigger,status,config_snapshot,
        intent_version,intent_hash,source_revision)
        SELECT id,'MANUAL','DRAFT',$1,1,repeat('f',64),$2 FROM profiles LIMIT 1 RETURNING id`,
      [payload,capture.revision])
      assert.equal(saved.rowCount,1)
      pending=action(peer,'edit',current,{...current.items[0],name:'Future only'}).then(
        id=>({id}),e=>({code:e.code}))
      let blocked=false
      for(let n=0;n<50&&!blocked;n++){
        const q=await reader.query('SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS blocked',[pid])
        blocked=q.rows[0].blocked
        if(!blocked) await wait(10)
      }
      assert.ok(blocked,'concurrent writer must wait for snapshot')
      assert.deepEqual(await readWebsiteRows(reader,{filters:{eligible:'true'}}),capture)
      await reader.query('COMMIT')
      assert.deepEqual(await pending,{id:source.id})
      await assert.rejects(lockWebsites(reader,capture.revision,false),{code:'JF001'})
      await assert.rejects(action(reader,'enabled',legacy,{enabled:false}),{code:'JF001'})
      const after=await readWebsiteRows(peer,{id:source.id})
      assert.equal(after.items[0].name,'Future only')
      assert.equal(after.items[0].eligible,true)
      assert.equal(BigInt(after.revision),BigInt(capture.revision)+1n)
      const stored=await owner.query('SELECT config_snapshot FROM search_runs WHERE id=$1',[saved.rows[0].id])
      assert.deepEqual(stored.rows[0].config_snapshot,payload)
      assert.deepEqual((await owner.query('SELECT count(*) AS n FROM dispatch_intents')).rows,before.rows)
      console.log('TEST-020 locked draft rehearsal, stale cross-source edit and unchanged history passed')
      return {id:saved.rows[0].id,payload,source:source.id}
    } finally {
      await reader.query('ROLLBACK')
      await pending
    }
  } finally {await peer.end()}
}
