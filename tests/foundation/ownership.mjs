import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { denied, row } from './entities.mjs'

export async function ownership(db, reader) {
  assert.deepEqual(await row(db,`SELECT s.cost_mode, l.cost_mode AS llm, s.policy,
    (SELECT count(*) FROM search_provider_connections)::int AS providers,
    (SELECT count(*) FROM provider_keys)::int AS keys,
    (SELECT count(*) FROM llm_connections)::int AS models
    FROM search_settings s CROSS JOIN llm_settings l`),
    {cost_mode:'FREE_ONLY',llm:'FREE_ONLY',policy:'PRIORITY_FAILOVER',providers:0,keys:0,models:0})
  await denied(db,"UPDATE search_settings SET cost_mode='PAID'",[])
  const connection = async (auth='AUTHENTICATED') => {
    const preset = auth==='KEYLESS' ? 'SEARXNG' : 'SERPER'
    return row(db,`INSERT INTO search_provider_connections
      (preset,adapter,label,endpoint_ref,auth_mode,billing_owner,priority,destination_approved)
      VALUES ($1,$1,'fixture',gen_random_uuid(),$2,gen_random_uuid(),1,true)
      RETURNING id,preset,endpoint_ref,billing_owner,auth_mode`,[preset,auth])
  }
  const a = await connection(), b = await connection(), keyless = await connection('KEYLESS')
  const mode = `INSERT INTO search_connection_modes
    (connection_id,preset,endpoint_ref,auth_mode,mode,revision,schema_version,restrictions,capabilities,
      account_ref,plan_ref,region,evidence_ref,verified_at,expires_at,qualified)
    VALUES($1,$2,$3,$4,'web',1,1,'{}','{}',$5,gen_random_uuid(),'mock',gen_random_uuid(),now(),now()+interval '1 hour',true)`
  const binding = c => [c.id,c.preset,c.endpoint_ref,c.auth_mode,c.billing_owner]
  await denied(db,mode,binding(keyless))
  await db.query(`UPDATE search_provider_connections SET evidence_state='VERIFIED',evidence_ref=gen_random_uuid(),
    verified_at=now(),expires_at=now()+interval '1 hour'`)
  for (const c of [a,b,keyless]) await db.query(mode,binding(c))
  const llm = async () => row(db,`INSERT INTO llm_connections
    (key,label,adapter_type,provider_preset,base_url,billing_owner,destination_approval)
    VALUES ($1,'fixture','mock','fixture','https://example.invalid',gen_random_uuid(),true) RETURNING id,billing_owner`,[randomUUID()])
  const l1 = await llm(), l2 = await llm()
  const insertKey = `INSERT INTO provider_keys(category,provider,search_connection_id,llm_connection_id,
    preset,endpoint_ref,billing_owner,label,priority) VALUES($1,$2,$3,$4,$5,$6,$7,'safe-label',1) RETURNING id`
  const search = c => ['SEARCH','SEARCH',c.id,null,c.preset,c.endpoint_ref,c.billing_owner]
  const model = l => ['LLM','LLM',null,l.id,null,null,l.billing_owner]
  const key = (await row(db,insertKey,search(a))).id
  const otherKey = (await row(db,insertKey,search(b))).id
  const modelKey = (await row(db,insertKey,model(l1))).id
  await db.query(insertKey,['RESEND','RESEND',null,null,null,null,randomUUID()])
  await denied(db,insertKey,search(keyless),'23503')
  await denied(db,insertKey,['SEARCH','SEARCH',null,null,null,null,a.billing_owner])
  await denied(db,insertKey,['SEARCH','LLM',a.id,null,a.preset,a.endpoint_ref,a.billing_owner])
  await denied(db,insertKey,['LLM','LLM',a.id,l1.id,null,null,l1.billing_owner])
  await denied(db,insertKey,['RESEND','RESEND',a.id,null,null,null,a.billing_owner])
  await denied(db,insertKey,['SEARCH','SEARCH',a.id,null,a.preset,b.endpoint_ref,a.billing_owner],'23503')
  await denied(db,'UPDATE provider_keys SET search_connection_id=$1 WHERE id=$2',[b.id,key])
  await denied(db,'UPDATE search_provider_connections SET endpoint_ref=gen_random_uuid() WHERE id=$1',[a.id])
  const route = (await row(db,`INSERT INTO llm_routes(connection_id,model_id,priority,capability_mode,timeout_ms,max_output_tokens)
    VALUES($1,'Fixture',1,'JSON_MODE',1000,100) RETURNING id`,[l1.id])).id
  const map = 'INSERT INTO llm_route_keys VALUES($1,$2,$3)'
  await db.query(map,[l1.id,route,modelKey])
  await denied(db,map,[l2.id,route,modelKey],'23503')
  await denied(db,map,[l1.id,route,key],'23503')
  const canary = randomUUID()
  for (const id of [key,otherKey,modelKey]) {
    await db.query("INSERT INTO credential_versions(key_id,version,last_four) VALUES($1,1,'1234')",[id])
    await db.query(`INSERT INTO credential_material VALUES($1,1,1,$2,$3,$4)`,
      [id,Buffer.from(canary),Buffer.from(id.replaceAll('-','').slice(0,24),'hex'),Buffer.alloc(16)])
  }
  await denied(db,"UPDATE credential_versions SET last_four='0000' WHERE key_id=$1",[key])
  await denied(db,"INSERT INTO credential_versions(key_id,version,last_four) VALUES($1,2,'12345')",[key],'22001')
  await db.query("INSERT INTO credential_versions(key_id,version,last_four) VALUES($1,2,'5678')",[modelKey])
  await denied(db,`INSERT INTO credential_material
    SELECT $1,2,encryption_version,encrypted_key,encryption_iv,encryption_tag
    FROM credential_material WHERE key_id=$2`,[modelKey,key],'23505')
  await denied(reader,'SELECT * FROM credential_material',[],'42501')
  await denied(reader,'SELECT * FROM credential_versions',[],'42501')
  await denied(reader,'UPDATE provider_keys SET enabled=true',[],'42501')
  assert.deepEqual(await row(reader,`SELECT
    has_table_privilege('masked_credentials','INSERT,UPDATE,DELETE') AS writable,
    pg_has_role('job_finder','MEMBER') AS admin`),{writable:false,admin:false})
  await denied(reader,'SELECT * FROM provider_keys',[],'42501')
  await denied(reader,'SELECT * FROM search_runs',[],'42501')
  const view = await row(reader,'SELECT * FROM masked_credentials WHERE id=$1',[key])
  assert.equal(view.last_four,'1234')
  assert.ok(!JSON.stringify(view).includes(canary))
  assert.ok(!Object.keys(view).some(k=>/encrypted|nonce|encryption|material/.test(k)))
  await db.query('DELETE FROM credential_material WHERE key_id=$1',[otherKey])
  assert.equal((await row(db,'SELECT version FROM credential_versions WHERE key_id=$1',[otherKey])).version,1)
  console.log('TEST-071 typed credential branches, ownership, nulls, keyless and masked runtime projection passed')
  return {a,b,keyless,key,otherKey,modelKey}
}
