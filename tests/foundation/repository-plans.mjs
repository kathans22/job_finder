import assert from 'node:assert/strict'
import { transaction } from '../../backend/src/db/transaction.ts'
import { readHistory } from '../../backend/src/repositories/runs.ts'
import { readRegistry } from '../../backend/src/repositories/registry.ts'
import { readEligible } from '../../backend/src/repositories/providers.ts'

function percentiles(values) {
  const sorted = values.toSorted((a, b) => a - b)
  return [0.5, 0.95, 0.99].map((p) => Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3)))
}

// Measure the actual restricted calls. Never log rows, SQL arguments or the connection string.
async function sample(pool, label, read, clients) {
  await transaction(pool, read)
  const latency = [],
    wait = [],
    statement = []
  const measured = {
    async connect() {
      const start = performance.now()
      const client = await pool.connect()
      wait.push(performance.now() - start)
      return client
    }
  }
  const once = async () => {
    const start = performance.now()
    await transaction(measured, async (db) => {
      const at = performance.now()
      await read(db)
      statement.push(performance.now() - at)
    })
    latency.push(performance.now() - start)
  }
  const start = performance.now()
  for (let group = 0; group < 3; group++) {
    for (let i = 0; i < 30; i += clients)
      await Promise.all(Array.from({ length: Math.min(30 - i, clients) }, once))
  }
  assert.equal(latency.length, 90)
  console.log(
    'PERF-004 repository',
    label,
    JSON.stringify({
      clients,
      total: percentiles(latency),
      wait: percentiles(wait),
      statement: percentiles(statement),
      perSecond: Math.round(90000 / (performance.now() - start))
    })
  )
}

async function explain(admin, label, sql, args) {
  const p = (await admin.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + sql, args)).rows[0][
    'QUERY PLAN'
  ][0].Plan
  const names = (n) => [n['Index Name'] ?? n['Node Type'], ...(n.Plans ?? []).flatMap(names)]
  console.log(
    'PERF-004 inner query',
    label,
    JSON.stringify({
      nodes: names(p),
      estimated: p['Plan Rows'],
      returned: p['Actual Rows'],
      hits: p['Shared Hit Blocks'],
      reads: p['Shared Read Blocks']
    })
  )
}

export async function repositoryPlans(admin, pool, { profile, scope, wonOp }) {
  const start = performance.now()
  await admin.query(
    `INSERT INTO quota_windows(scope_id,dimension,starts_at,ends_at,timezone,reset_rule,limit_amount)
    SELECT $1,'daily',now()-(n+1)*interval '1 day',now()-n*interval '1 day','UTC','fixture',10
    FROM generate_series(1,1000) n`,
    [scope]
  )
  await admin.query(
    `INSERT INTO search_page_checkpoints
    (operation_id,run_id,stream_generation,batch_key,attempt_id)
    SELECT c.operation_id,c.run_id,c.stream_generation,lpad(n::text,64,'0'),c.attempt_id
    FROM search_page_checkpoints c CROSS JOIN generate_series(1,1000) n
    WHERE c.operation_id=$1 AND c.completed`,
    [wonOp]
  )
  await admin.query(`WITH connections AS (
    INSERT INTO search_provider_connections(preset,adapter,label,endpoint_ref,auth_mode,billing_owner,
      priority,destination_approved,evidence_state,evidence_ref,verified_at,expires_at,enabled)
    SELECT 'SEARXNG','SEARXNG','fixture',gen_random_uuid(),'KEYLESS',gen_random_uuid(),
      n+10,true,'VERIFIED',gen_random_uuid(),now(),now()+interval '1 hour',n<=24
      FROM generate_series(1,1000) n RETURNING id,preset,endpoint_ref,auth_mode,billing_owner
    )
    INSERT INTO search_connection_modes(connection_id,preset,endpoint_ref,auth_mode,mode,revision,
      schema_version,restrictions,capabilities,account_ref,plan_ref,region,evidence_ref,verified_at,expires_at,
      qualified,expected_scopes)
    SELECT id,preset,endpoint_ref,auth_mode,'fixture',1,1,'{}','{}',billing_owner,gen_random_uuid(),
      'fixture',gen_random_uuid(),now(),now()+interval '1 hour',true,1 FROM connections`)
  await admin.query("UPDATE search_settings SET permitted_modes=ARRAY['fixture']")
  console.log(
    'PERF-004 window, stream, destination and mode seed ms',
    Math.round(performance.now() - start)
  )
  await admin.query(
    'ANALYZE search_page_checkpoints,quota_windows,search_provider_connections,search_connection_modes'
  )
  await explain(
    admin,
    'window',
    `SELECT id FROM quota_windows WHERE scope_id=$1 AND starts_at<=now()
    AND (ends_at IS NULL OR ends_at>now()) ORDER BY starts_at DESC LIMIT 1`,
    [scope]
  )
  await explain(
    admin,
    'stream',
    `SELECT id FROM search_page_checkpoints WHERE operation_id=$1
    AND stream_generation=1 AND batch_key=repeat('a',64)`,
    [wonOp]
  )
  await explain(
    admin,
    'candidates',
    `SELECT c.id FROM search_provider_connections c JOIN search_connection_modes m
    ON m.connection_id=c.id AND m.revision=c.revision WHERE c.enabled AND c.archived_at IS NULL
    AND m.qualified AND m.mode='fixture' ORDER BY c.priority,c.id LIMIT 50`,
    []
  )
  for (const clients of [1, 8]) {
    await sample(
      pool,
      'history',
      async (c) => assert.equal((await readHistory(c, profile)).length, 50),
      clients
    )
    await sample(
      pool,
      'registry',
      async (c) => assert.equal((await readRegistry(c)).sources.length, 15),
      clients
    )
    await sample(
      pool,
      'candidates',
      async (c) => assert.equal((await readEligible(c, 'fixture')).length, 24),
      clients
    )
  }
  await admin.query("UPDATE search_settings SET permitted_modes='{}'")
}
