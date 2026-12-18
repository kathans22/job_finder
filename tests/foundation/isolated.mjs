import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { Client } from 'pg'
import { dependencies } from '../../backend/src/services/readiness.ts'
import { localEndpoint } from './local-docker.mjs'

const endpoint = localEndpoint(process.env.DOCKER_HOST, () =>
  spawnSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],
    {encoding:'utf8',timeout:5000}).stdout?.trim())
const dockerEnv = {...process.env, DOCKER_HOST:endpoint, COMPOSE_DISABLE_ENV_FILE:'1'}
delete dockerEnv.DOCKER_CONTEXT
delete dockerEnv.COMPOSE_ENV_FILES

const project = 'jfcheck' + randomBytes(8).toString('hex')
const admin = randomBytes(24).toString('hex')
const runtime = randomBytes(24).toString('hex')
const db = 'job_finder_test'
const url = (name,password) => 'postgresql://' + name + ':' + password + '@127.0.0.1:5433/' + db
const redis = 'redis://127.0.0.1:6380'
const ownerUrl = url('job_finder',admin)
const runtimeUrl = url('job_runtime',runtime)
const base = { PATH:process.env.PATH, SYSTEMROOT:process.env.SYSTEMROOT,
  TEMP:process.env.TEMP, TMP:process.env.TMP, NODE_ENV:'test' }

function compose(...args) {
  const result = spawnSync('docker',['--host',endpoint,'compose','--project-name',project,'-f','docker-compose.yml',...args],
    { env:{...dockerEnv,POSTGRES_DB:db,POSTGRES_PASSWORD:admin},
      timeout:120000, stdio:'inherit' })
  assert.equal(result.status,0,'isolated Compose failed: '+args[0])
}
function client(connectionString) {
  return new Client({connectionString,connectionTimeoutMillis:3000,statement_timeout:5000})
}

async function checkRecovery() {
  const services = dependencies(runtimeUrl,redis)
  try {
    assert.equal(await services.ready(),true)
    for (const service of ['redis','postgres']) {
      compose('stop','-t','2',service)
      assert.equal(await services.ready(),false)
      compose('up','-d','--wait','--no-deps',service)
      let recovered = false
      for (let i=0; i<10 && !recovered; i++) {
        await sleep(300)
        recovered = await services.ready()
      }
      assert.ok(recovered, service+' did not recover')
      console.log(service,'outage and same-client recovery passed')
    }
  } finally { await services.close() }
}

async function checkLedger() {
  const file = 'backend/migrations/001_schema_migrations.sql'
  assert.ok(readFileSync(file,'utf8').trim())
  const run = expected => {
    const result = spawnSync(process.execPath,['src/db/migrate.ts'],{cwd:'backend',timeout:15000,
      env:{...base,DATABASE_URL:ownerUrl,REDIS_URL:redis},stdio:'pipe'})
    assert.equal(result.status,expected,'ledger process status')
  }
  const owner = client(ownerUrl)
  const reader = client(runtimeUrl)
  await owner.connect()
  try {
    // Fail the real runner's first ledger insert after the table DDL succeeded.
    // PostgreSQL sequences survive rollback, providing evidence of the injection.
    await owner.query(`
      CREATE SEQUENCE fixture_attempt;
      CREATE FUNCTION fixture_fail() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM nextval('fixture_attempt');
          RAISE EXCEPTION 'fixture rollback';
        END $$;
      CREATE FUNCTION fixture_attach() RETURNS event_trigger LANGUAGE plpgsql AS $$
        BEGIN
          EXECUTE 'CREATE TRIGGER abort_insert BEFORE INSERT ON public.schema_migrations FOR EACH ROW EXECUTE FUNCTION fixture_fail()';
        END $$;
      CREATE EVENT TRIGGER fixture_ddl ON ddl_command_end
        WHEN TAG IN ('CREATE TABLE') EXECUTE FUNCTION fixture_attach();
    `)
    try {
      run(1)
      assert.equal((await owner.query('SELECT is_called FROM fixture_attempt')).rows[0].is_called,true)
    } finally { await owner.query('DROP EVENT TRIGGER fixture_ddl') }
    assert.equal((await owner.query("SELECT to_regclass('public.schema_migrations') AS ledger")).rows[0].ledger,null)
    run(0)
    const ledger = async () => (await owner.query('SELECT * FROM public.schema_migrations ORDER BY filename')).rows
    const before = await ledger()
    assert.equal(before.length,1)
    assert.equal(before[0].filename,'001_schema_migrations.sql')
    run(0)
    assert.deepEqual(await ledger(),before)
    await reader.connect()
    await assert.rejects(reader.query('SELECT * FROM public.schema_migrations'),{code:'42501'})
    await owner.query("UPDATE public.schema_migrations SET checksum = repeat('0',64)")
    run(1)
    console.log('ledger rollback, replay, runtime denial and drift rejection passed')
  } finally { await reader.end(); await owner.end() }
}

async function main() {
  compose('config','--quiet')
  try {
    compose('up','-d','--wait','--pull','never')
    const owner = client(ownerUrl)
    await owner.connect()
    try {
      assert.equal((await owner.query('SELECT current_database() AS db')).rows[0].db,db)
      // Generated hexadecimal fixture only, no owner-supplied SQL inputs.
      await owner.query("CREATE ROLE job_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '"+runtime+"'")
    } finally { await owner.end() }
    const reader = client(runtimeUrl)
    await reader.connect()
    try {
      await assert.rejects(reader.query('CREATE TABLE public.forbidden(id int)'),{code:'42501'})
    } finally { await reader.end() }
    await checkRecovery()
    const smoke = spawnSync(process.execPath,['tests/foundation/smoke.test.mjs','--local-test'],
      {env:{...base,JF_RUNTIME_FIXTURE:runtime},stdio:'inherit',timeout:75000})
    assert.equal(smoke.status,0,'isolated API smoke')
    await checkLedger()
  } finally {
    // Random test-only project. No external or explicitly named volumes.
    compose('down','--volumes','--timeout','3')
  }
}
main().catch(error => {
  console.error('Isolated verification failed:',error.code ?? 'check',error.code === 'ENOENT' ? error.path :
    error.code === 'ERR_ASSERTION' ? error.message.split('\n')[0] : '')
  process.exitCode = 1
})
