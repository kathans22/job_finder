import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { claimRun } from '../../backend/src/repositories/runs.ts'
import { databasePool } from '../../backend/src/db/pool.ts'
import { transaction } from '../../backend/src/db/transaction.ts'
import { denied, row } from './entities.mjs'
import { registryCases } from './repository-registry.mjs'
import { accountingCases } from './repository-accounting.mjs'
import { discoveryCases } from './repository-discoveries.mjs'
import { deliveryCases } from './repository-delivery.mjs'

async function boundaries(admin, reader, pool) {
  for (const sql of [
    'SET ROLE job_repository_owner',
    'SELECT repository.owner(gen_random_uuid())',
    'SELECT * FROM profiles',
    'SELECT * FROM credential_material',
    'SELECT * FROM schema_migrations',
    'DELETE FROM provider_request_attempts',
    'CREATE TABLE repository.untrusted(x int)'
  ]) {
    await denied(reader, sql, [], '42501')
  }
  const rights = await row(
    reader,
    `SELECT pg_has_role('job_repository_owner','MEMBER') AS inherited,
    has_schema_privilege('public','CREATE') AS public_create,
    has_schema_privilege('repository','CREATE') AS repo_create`
  )
  assert.deepEqual(rights, { inherited: false, public_create: false, repo_create: false })
  const owner = await row(
    admin,
    `SELECT rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,
    has_table_privilege(rolname,'credential_material','SELECT,INSERT,UPDATE,DELETE') AS vault
    FROM pg_roles WHERE rolname='job_repository_owner'`
  )
  assert.ok(Object.values(owner).every((v) => v === false))
  const routines = await reader.query(`SELECT p.proname,p.prosecdef,p.proconfig,
    pg_get_userbyid(p.proowner) AS owner,has_function_privilege(p.oid,'EXECUTE') AS allowed,
    EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee=0 AND privilege_type='EXECUTE') AS exposed FROM pg_proc p
    WHERE p.pronamespace='repository'::regnamespace`)
  assert.equal(new Set(routines.rows.map((r) => r.proname)).size, 22)
  assert.equal(routines.rowCount, 22)
  for (const fn of routines.rows) {
    assert.equal(fn.owner, 'job_repository_owner')
    assert.equal(fn.prosecdef, true)
    assert.equal(fn.exposed, false)
    assert.equal(fn.allowed, !['lease', 'owner'].includes(fn.proname))
    assert.equal(fn.proconfig[0].replaceAll(' ', ''), 'search_path=pg_catalog,public,pg_temp')
  }
  const prior = await row(reader, 'SELECT repository.profile() AS data')
  await reader.query('CREATE TEMP TABLE profiles (id uuid)')
  assert.deepEqual(await row(reader, 'SELECT repository.profile() AS data'), prior)
  await reader.query('DROP TABLE pg_temp.profiles')
  const held = await Promise.all(Array.from({ length: 4 }, () => pool.connect()))
  try {
    await assert.rejects(
      transaction(pool, (c) => c.query('SELECT 1')),
      { reason: 'UNAVAILABLE' }
    )
  } finally {
    for (const client of held) client.release()
  }
  const leaked = []
  try {
    await transaction(pool, (c) => c.query("SELECT 'synthetic-canary'::integer"))
    assert.fail('expected an invalid integer')
  } catch (error) {
    assert.equal(error.reason, 'INVALID')
    leaked.push(JSON.stringify(error), error.message, error.stack)
  }
  assert.ok(!leaked.join('').includes('synthetic-canary'))
  await transaction(pool, async (c) => {
    assert.equal((await row(c, 'SELECT current_user AS name')).name, 'job_runtime')
    await c.query("SELECT set_config('fixture.identity','canary',true)")
  })
  await transaction(pool, async (c) => {
    assert.ok(!(await row(c, "SELECT current_setting('fixture.identity',true) AS prior")).prior)
  })
  await admin.query('BEGIN')
  try {
    await admin.query('SELECT pg_advisory_xact_lock(41017)')
    await assert.rejects(
      transaction(pool, (c) => c.query('SELECT pg_advisory_xact_lock(41017)')),
      { reason: 'UNAVAILABLE' }
    )
  } finally {
    await admin.query('ROLLBACK')
  }
  // Destroy a checked-out fixture connection and prove that the next checkout works.
  let disconnected = false
  await assert.rejects(
    transaction(pool, async (c) => {
      const { pid } = await row(c, 'SELECT pg_backend_pid() AS pid')
      disconnected = (await row(admin, 'SELECT pg_terminate_backend($1,1000) AS stopped', [pid])).stopped
      await c.query('SELECT 1')
    }),
    { reason: 'UNAVAILABLE' }
  )
  assert.equal(disconnected, true)
  await transaction(pool, (c) => c.query('SELECT 1'))
  console.log('TEST-017 restricted permissions, shadowing, saturation, timeout and recovery passed')
}

export async function repositories(admin, reader, runtimeUrl, fixture) {
  assert.equal((await row(admin, 'SELECT current_database() AS db')).db, 'job_finder_test')
  const pool = databasePool(runtimeUrl)
  const tx = (work) => transaction(pool, work)
  try {
    await boundaries(admin, reader, pool)
    if (process.argv.includes('--plans')) {
      const { repositoryPlans } = await import('./repository-plans.mjs')
      await repositoryPlans(admin, pool, fixture)
    }
    const base = await registryCases(admin, tx, fixture)
    const usage = await accountingCases(admin, tx, { ...fixture, ...base })
    await discoveryCases(admin, tx, { ...base, ...usage })
    await usage.expireSettlement()
    // Preserve outstanding charges on the abandoned fixture. Use a distinct clean run for delivery.
    await admin.query("UPDATE search_runs SET status='FAILED' WHERE id=$1", [base.lease.run])
    const deliveryLease = { profile: base.lease.profile, run: randomUUID(), fence: randomUUID() }
    await tx((c) => claimRun(c, deliveryLease, base.revision, base.digest))
    await deliveryCases(admin, tx, { ...base, lease: deliveryLease })
    console.log('TEST-017 restricted PostgreSQL repositories passed')
  } finally {
    await pool.end()
  }
}
