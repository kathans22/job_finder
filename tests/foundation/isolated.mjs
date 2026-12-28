import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { execFile, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { Client } from 'pg'
import { dependencies } from '../../backend/src/services/readiness.ts'
import { localEndpoint } from './local-docker.mjs'
import { entities } from './entities.mjs'
import { ownership } from './ownership.mjs'
import { accounting } from './accounting.mjs'
import { plans } from './plans.mjs'
import { repositories } from './repositories.mjs'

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
      if(service==='postgres'){
        const partial=await services.status()
        assert.equal(partial.database,'unavailable')
        assert.equal(partial.worker,'unknown')
        assert.equal(partial.redis,'ready')
      }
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

// TEST-015. Keep these pins independent of the runner and candidate directory.
const first = '001_schema_migrations.sql'
const lf = '995005d3d5db8e2c0273f80cd26f4a80ab9caafdc6b786daeaa2eed88931726e'
const crlf = 'c66ea306fa5fd5be70536e27590ab2523dcfa006e11969212de3e3f6460819f5'
const manifest = [
  [first, lf],
  ['002_core.sql', '43d6f74c787f96764fcc8fad86bb823f9222da71593143e06d40ebab1491773d'],
  ['003_registry_seed.sql', 'f5e6ec7bec58d101fe8bcd761a6dee611083b33066411e91e6a874db4af0b233'],
  ['004_provider_ownership.sql', '77d0006b8d693d969ad7b5228e12952a08ee575df0b669f214ba50426ee2ff64'],
  ['005_accounting.sql', '581319f9fb27ab92d56fad0bc4f945c2e73bbb42f58042cceec77616f10812ab'],
  ['006_delivery.sql', 'aa8b773f9a83448e99ecae2dee6bede17e5123025bcb5d8d0e6d0dd4402b571f'],
  ['007_repository_access.sql','a31133d44f94797df97e986f85e8fbb11918b2498e002fd5a54eefbf1670cd2c'],
  ['008_queue_foundation.sql','a8a347d3febc2216658f7fae47fbbe4151ce0610c3d7fa5adb52edb1013c4dad'],
  ['009_website_management.sql','10f3e71d3a2b4d5151004501468387bf33a5f18151514ece0ae6197979306362']
]
const sha = data => createHash('sha256').update(data).digest('hex')
const execute = promisify(execFile)

async function runMigration(databaseUrl, cwd, expected = 0) {
  const status = await execute(process.execPath, [resolve('backend/src/db/migrate.ts')], {
    cwd, timeout: 15000, env: {...base, DATABASE_URL: databaseUrl, REDIS_URL: redis}
  }).then(() => 0, err => {
    if (err.killed || err.signal) return -1
    if (err.code === 1 && err.stderr.trim() === 'Migration lock unavailable.') return 'locked'
    return err.code
  })
  assert.equal(status, expected, 'migration process status')
}

async function checkPortability(dbClient) {
  assert.equal((await dbClient.query('SELECT current_database() AS db')).rows[0].db, 'job_finder_test')
  const cwd = await mkdtemp(join(tmpdir(), 'jf-ledger-'))
  const dir = join(cwd, 'migrations')
  const write = (name, value) => writeFile(join(dir, name), value)
  const run = (expected = 0) => runMigration(ownerUrl, cwd, expected)
  const ledger = async () => (await dbClient.query(
    'SELECT filename, checksum, applied_at FROM public.schema_migrations ORDER BY filename'
  )).rows
  try {
    await mkdir(dir)
    const unix = readFileSync('backend/migrations/' + first, 'utf8').replaceAll('\r\n', '\n')
    const windows = unix.replaceAll('\n', '\r\n')
    assert.equal(sha(unix), lf)
    assert.equal(sha(windows), crlf)
    await write(first, unix + '-- changed')
    await run(1)
    assert.equal((await dbClient.query("SELECT to_regclass('public.schema_migrations') AS t")).rows[0].t, null)
    await write(first, windows)
    await run()
    const fresh = await ledger()
    assert.deepEqual(fresh.map(r => [r.filename, r.checksum]), [[first, lf]])
    await write(first, unix)
    await run()
    assert.deepEqual(await ledger(), fresh)
    // Reproduce a pre-upgrade Windows ledger in this synthetic DB only.
    await dbClient.query('UPDATE public.schema_migrations SET checksum=$1 WHERE filename=$2', [crlf, first])
    const legacy = await ledger()
    await run()
    await write(first, windows)
    await run()
    assert.deepEqual(await ledger(), legacy)
    await write(first, windows + ' ')
    await run(1)
    await write(first, unix)
    const second = '002_fixture.sql'
    const third = '003_fixture.sql'
    const ddl = 'CREATE TABLE public.fixture_upgrade(id integer PRIMARY KEY);\n'
    await write(third, 'SELECT 1;')
    await run(1) // missing 002
    await write(second, Buffer.concat([Buffer.from('--'), Buffer.from([255]), Buffer.from('\nSELECT 1;')]))
    await run(1) // invalid UTF-8 would otherwise decode as a harmless SQL comment
    await write(third, 'SELECT 1 / 0;')
    await write(second, ddl)
    await run(1) // failure after 002
    assert.deepEqual(await ledger(), legacy)
    assert.equal((await dbClient.query("SELECT to_regclass('public.fixture_upgrade') AS t")).rows[0].t, null)
    const insert = 'INSERT INTO public.fixture_upgrade VALUES (1);'
    await write(third, insert)
    await Promise.all([run(), run()])
    const upgraded = await ledger()
    assert.deepEqual(upgraded.map(r => [r.filename, r.checksum]),
      [[first, crlf], [second, sha(ddl)], [third, sha(insert)]])
    assert.deepEqual(upgraded[0], legacy[0])
    assert.deepEqual((await dbClient.query('SELECT id FROM public.fixture_upgrade')).rows, [{id:1}])
    await write(second, ddl.replaceAll('\n', '\r\n'))
    await run(1)
    assert.deepEqual(await ledger(), upgraded)
    await write(second, ddl)
    await dbClient.query('BEGIN')
    try {
      await dbClient.query('SELECT pg_advisory_xact_lock(41001)')
      const start = performance.now()
      await run('locked')
      assert.ok(performance.now() - start >= 1900, 'lock not held')
    } finally { await dbClient.query('ROLLBACK') }
    await run()
    assert.deepEqual(await ledger(), upgraded)
    // Preserve the synthetic ledger separately so the real install starts empty.
    await dbClient.query('CREATE SCHEMA fixture_only')
    await dbClient.query('ALTER TABLE public.fixture_upgrade SET SCHEMA fixture_only')
    await dbClient.query('ALTER TABLE public.schema_migrations SET SCHEMA fixture_only')
    console.log('TEST-015 historical 001 digests, tamper, gap, atomic suffix, concurrency and strict later bytes passed')
  } finally {
    await rm(cwd, {recursive:true, force:true})
  }
}

// This is a disposable, randomly named Compose project. 006 is populated before 007.
// Both failures must leave the application ledger, role state and sentinel unchanged.
async function populatedUpgrade(owner) {
  const dir = await mkdtemp(join(tmpdir(),'jf-upgrade-'))
  const scripts = join(dir,'migrations')
  const apply = expected => runMigration(ownerUrl,dir,expected)
  const ledger = async () => (await owner.query(
    'SELECT filename,checksum,applied_at FROM public.schema_migrations ORDER BY filename')).rows
  try {
    await mkdir(scripts)
    for (const [name] of manifest.slice(0,6)) {
      await writeFile(join(scripts,name),readFileSync(join('backend','migrations',name)))
    }
    await apply(0)
    const prior = await ledger()
    assert.deepEqual(prior.map(r=>[r.filename,r.checksum]),manifest.slice(0,6))
    const {rows:[sentinel]} = await owner.query('INSERT INTO profiles(active) VALUES(false) RETURNING id')
    const name=manifest[6][0]
    const sql=readFileSync(join('backend','migrations',name))
    assert.equal(sha(sql),manifest[6][1])
    await writeFile(join(scripts,name),sql)
    await owner.query('CREATE ROLE job_repository_owner NOLOGIN')
    try {
      await apply(1)
      assert.deepEqual(await ledger(),prior)
      assert.equal((await owner.query("SELECT to_regnamespace('repository') AS id")).rows[0].id,null)
    } finally { await owner.query('DROP ROLE job_repository_owner') }
    await writeFile(join(scripts,'008_fixture.sql'),'SELECT 1/0;')
    await apply(1)
    assert.deepEqual(await ledger(),prior)
    assert.equal((await owner.query("SELECT to_regrole('job_repository_owner') AS id")).rows[0].id,null)
    assert.equal((await owner.query("SELECT to_regnamespace('repository') AS id")).rows[0].id,null)
    // Keep the historical failing suffix above intact. Build a separate populated 007 installation.
    const upgrade = join(dir,'queue')
    const migrations = join(upgrade,'migrations')
    await mkdir(migrations,{recursive:true})
    for (const [filename] of manifest.slice(0,7)) {
      await writeFile(join(migrations,filename),readFileSync(join('backend','migrations',filename)))
    }
    await runMigration(ownerUrl,upgrade)
    const seven = await ledger()
    assert.deepEqual(seven.map(r=>[r.filename,r.checksum]),manifest.slice(0,7))
    const {rows:[pending]} = await owner.query(`WITH legacy AS (
      INSERT INTO search_runs(profile_id,trigger,status,source_revision,config_snapshot,intent_version,intent_hash)
      VALUES($1,'MANUAL','PENDING',1,'{}',1,repeat('a',64)) RETURNING id
    ) INSERT INTO dispatch_intents(logical_job_id,generation,kind,run_id,available_at)
      SELECT id,1,'SEARCH',id,now() FROM legacy RETURNING *`,[sentinel.id])
    const [queueFile,digest] = manifest[7]
    const queueBytes=readFileSync(join('backend','migrations',queueFile))
    assert.equal(sha(queueBytes),digest)
    await writeFile(join(migrations,queueFile),queueBytes)
    await writeFile(join(migrations,'009_fixture.sql'),'SELECT 1/0;')
    await runMigration(ownerUrl,upgrade,1)
    assert.deepEqual(await ledger(),seven)
    assert.equal((await owner.query("SELECT to_regnamespace('execution') AS id")).rows[0].id,null)
    const registryDir=join(dir,'websites')
    const installed=join(registryDir,'migrations')
    await mkdir(installed,{recursive:true})
    for (const [filename] of manifest.slice(0,8))
      await writeFile(join(installed,filename),readFileSync(join('backend','migrations',filename)))
    await runMigration(ownerUrl,registryDir)
    const eight=await ledger()
    assert.deepEqual(eight.map(r=>[r.filename,r.checksum]),manifest.slice(0,8))
    const registryFile=manifest[8][0]
    await writeFile(join(installed,registryFile),readFileSync(join('backend','migrations',registryFile)))
    await writeFile(join(installed,'010_fixture.sql'),'SELECT 1/0;')
    await runMigration(ownerUrl,registryDir,1)
    assert.deepEqual(await ledger(),eight)
    assert.equal((await owner.query("SELECT to_regproc('repository.website_read') AS id")).rows[0].id,null)
    assert.deepEqual(await ledger(),eight)
    console.log('TEST-020 populated atomic suffix rollback passed')
    assert.deepEqual((await ledger()).slice(0,7),seven)
    assert.deepEqual((await owner.query('SELECT * FROM dispatch_intents WHERE id=$1',[pending.id])).rows,[pending])
    assert.equal((await owner.query('SELECT FROM execution.queue_actions')).rowCount,0)
    assert.equal((await owner.query('SELECT FROM execution.fixture')).rowCount,0)
    console.log('TEST-018 populated 007 upgrade, late rollback and legacy isolation passed')
    assert.deepEqual((await ledger()).slice(0,6),prior)
    assert.equal((await owner.query('SELECT revision FROM profiles WHERE id=$1',[sentinel.id])).rows[0].revision,'1')
    console.log('TEST-017 populated 006 upgrade, role collision, late rollback and preserved receipts passed')
  } finally { await rm(dir,{recursive:true,force:true}) }
}


async function checkLedger() {
  const file = 'backend/migrations/001_schema_migrations.sql'
  assert.ok(readFileSync(file,'utf8').trim())
  const priorDir=await mkdtemp(join(tmpdir(),'jf-historical-'))
  const run = (expected, current=true) => {
    const result = spawnSync(process.execPath,[resolve('backend/src/db/migrate.ts')],{cwd:current?'backend':priorDir,timeout:15000,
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
    await checkPortability(owner)
    assert.equal((await owner.query("SELECT to_regclass('public.schema_migrations') AS ledger")).rows[0].ledger,null)
    if (process.argv.includes('--legacy-upgrade')) {
      await owner.query(readFileSync(file,'utf8'))
      await owner.query('INSERT INTO public.schema_migrations(filename,checksum) VALUES($1,$2)',[first,crlf])
      manifest[0][1] = crlf
      await populatedUpgrade(owner)
    }
    // Keep the historical 22-routine validator and its entire workload on 008.
    await mkdir(join(priorDir,'migrations'))
    for(const [name] of manifest.slice(0,8))
      await writeFile(join(priorDir,'migrations',name),readFileSync(join('backend','migrations',name)))
    run(0,false)
    const ledger = async () => (await owner.query('SELECT * FROM public.schema_migrations ORDER BY filename')).rows
    const before = await ledger()
    assert.deepEqual(before.map(row => [row.filename, row.checksum]), manifest.slice(0,8))
    assert.equal(before[0].filename,'001_schema_migrations.sql')
    run(0,false)
    assert.deepEqual(await ledger(),before)
    await reader.connect()
    await assert.rejects(reader.query('SELECT * FROM public.schema_migrations'),{code:'42501'})
    const peer = client(ownerUrl)
    await peer.connect()
    try {
      const records = await entities(owner,peer,()=>run(0,false))
      const bindings = await ownership(owner,reader)
      const ledgerIds = await accounting(owner,peer,{...records,...bindings})
      // Exercise the installed routines through the restricted login.
      if (process.argv.includes('--plans')) await plans(ownerUrl,{...records,...ledgerIds})
      await repositories(owner,reader,runtimeUrl,{...records,...bindings,...ledgerIds})
      run(0)
      const installed=await ledger()
      assert.deepEqual(installed.slice(0,8),before)
      assert.deepEqual(installed.map(r=>[r.filename,r.checksum]),manifest)
      run(0)
      assert.deepEqual(await ledger(),installed)
      await (await import('./website-storage.mjs')).websitePermissions(reader)
      console.log('TEST-020 populated 008 upgrade and full permissions passed')
      const ctx={owner,reader,runtimeUrl,bindings,project,redis,compose,base}
      const withStatus=!process.argv.includes('--database-only')
      if (withStatus) await (await import('./queue-status.mjs')).absent(ctx)
      const {queueStorage}=await import('./queue-storage.mjs')
      await queueStorage(ctx)
      if (withStatus) await (await import('./queue-plans.mjs')).queuePlans(ctx)
    } finally { await peer.end() }
    await (await import('./website-storage.mjs')).websiteStorage({owner,reader,runtimeUrl})
    const history=await (await import('./website-snapshot.mjs')).websiteSnapshotCases({owner,reader,runtimeUrl})
    run(0)
    await owner.query("UPDATE public.schema_migrations SET checksum = repeat('0',64)")
    run(1)
    console.log('ledger rollback, replay, runtime denial and drift rejection passed')
    return history
  } finally { await reader.end(); await owner.end(); await rm(priorDir,{recursive:true,force:true}) }
}

async function freshInstall(){
  const owner=client(ownerUrl)
  const reader=client(runtimeUrl)
  await owner.connect()
  await reader.connect()
  try {
    const {apiContext,websiteApi}=await import('./website-api.mjs')
    const ctx={owner,runtimeUrl,redis}
    await apiContext(ctx,async({api,send})=>{
      await api.get('/api/health/ready').expect(503)
      const response=await send('get')
      console.log('TEST-020 pre-schema registry',response.status,
        /^[A-Z_]{1,28}$/.test(response.body?.errorCode)?response.body.errorCode:'unknown')
      assert.equal(response.status,503)
    })
    await runMigration(ownerUrl,resolve('backend'))
    const ledger=async()=>(await owner.query('SELECT * FROM schema_migrations ORDER BY filename')).rows
    const installed=await ledger()
    assert.deepEqual(installed.map(r=>[r.filename,r.checksum]),manifest)
    await runMigration(ownerUrl,resolve('backend'))
    assert.deepEqual(await ledger(),installed)
    await (await import('./website-storage.mjs')).websitePermissions(reader)
    const {rows:[seed]}=await reader.query("SELECT repository.website_read(NULL,'{}',NULL,NULL,51) AS data")
    assert.deepEqual([seed.data.items.length,seed.data.items.filter(s=>s.enabled).length,
      seed.data.items.flatMap(s=>s.searchDomains).length,seed.data.items.flatMap(s=>s.allowedUrlScopes).length,
      seed.data.eligibleCount],[15,11,16,17,0])
    console.log('TEST-020 fresh install, replay, permissions and healthy zero passed')
    if(!process.argv.includes('--database-only')){
    const smoke = spawnSync(process.execPath,['tests/foundation/smoke.test.mjs','--local-test'],
      {env:{...base,JF_RUNTIME_FIXTURE:runtime},stdio:'inherit',timeout:75000})
    assert.equal(smoke.status,0,'isolated API smoke')
    }
    await websiteApi(ctx)
    if (process.argv.includes('--plans') || process.env.JF_WEBSITE_PLANS==='1')
      await (await import('./website-plans.mjs')).websitePlans(ctx)
    if(process.argv.includes('--website-browser'))
      await (await import('./website-browser.mjs')).websiteBrowser(ctx)
  }finally{await reader.end();await owner.end()}
}

async function main(fresh) {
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
    if(fresh) {
      await freshInstall()
      const {apiContext}=await import('./website-api.mjs')
      await apiContext({runtimeUrl,redis},async({api,get,send,auth})=>{
        await api.get('/api/health/ready').expect(200)
        const state=await get('?includeArchived=true')
        compose('stop','-t','2','postgres')
        await send('get').expect(503)
        const partial=await api.get('/api/system/status').set(auth).expect(200)
        assert.equal(partial.body.data.registry.state,'unknown')
        compose('up','-d','--wait','--no-deps','postgres')
        await runMigration(ownerUrl,resolve('backend'))
        assert.deepEqual(await get('?includeArchived=true'),state)
        await api.get('/api/health/ready').expect(200)
        console.log('TEST-020 registry outage, restart, replay and recovery passed')
      })
      return
    }
    if (!process.argv.includes('--database-only')) await checkRecovery()
    const history=await checkLedger()
    compose('stop','-t','2','postgres')
    compose('up','-d','--wait','--no-deps','postgres')
    const restarted=client(ownerUrl)
    await restarted.connect()
    try{
      const stored=await restarted.query('SELECT config_snapshot FROM search_runs WHERE id=$1',[history.id])
      assert.deepEqual(stored.rows[0].config_snapshot,history.payload)
      assert.equal((await restarted.query('SELECT name FROM website_sources WHERE id=$1',[history.source])).rows[0].name,'Future only')
      console.log('TEST-020 original snapshot and committed edit survived restart')
    }finally{await restarted.end()}
  } finally {
    // Random test-only project. No external or explicitly named volumes.
    compose('down','--volumes','--timeout','3')
  }
}
main(true).then(()=>main(false)).catch(error => {
  const line = error.stack?.match(/(website-[a-z]+|queue-[a-z]+|repository-[a-z]+|repositories|entities|ownership|accounting|plans|isolated)\.mjs:\d+/)?.[0]
  if (error.reason) console.error('Repository failure',error.reason)
  if (line) console.error('Fixture location',line)
  console.error('Isolated verification failed:',error.code ?? 'check',error.code === 'ENOENT' ? error.path :
    error.code === 'ERR_ASSERTION' ? error.message.split('\n')[0] : '')
  process.exitCode = 1
})
