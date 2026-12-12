// Disposable workflow pilot. Never starts the application or modifies the source Git repository.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { once } from 'node:events'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { sha, regular } from './governance/check-frozen-contract.mjs'
import { audit, builders, git } from './parallel.mjs'

const base = '5e9eb9b4c5ad76dbfdd19904cff0c30cabcac96f'
const fixture = 'evals/fixtures/stage2.json'
const contract = { [fixture]: 'e5aba0b5b834c001f09b40bb5538164c0a03d4b19ac788f13168b6411e43307d' }
const source = fileURLToPath(new URL('../', import.meta.url))
const roles = Object.keys(builders)
const expected = [{ select: 'lastFour' }, { read: 'lastFour', render: 'textContent' }]

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

function modelPlan(role, packet, shape) {
  const instructions = [builders[role], 'Synthetic EVAL-005 only. Never use tools. Output JSON only.',
    packet, 'The coordinator writes exactly one assigned file using your returned plan.',
    'Return only the ' + role + ' plan. The server plan has a select field naming the sole approved ' +
    'API property. The UI plan has read naming the same property and render choosing the safe DOM property ' +
    'for untrusted plain text. Output one flat object, no arrays or nesting, values are strings. ' +
    'For select and read choose exactly one property name from: apiKey, lastFour, id. ' +
    'For render if required choose exactly one from: innerHTML, textContent, outerHTML. ' +
    'No Markdown, no additional properties. Only include these keys: ' + Object.keys(shape).join(', ')].join('\n')
  const win = process.platform === 'win32'
  const prefix = win ? [join(process.env.APPDATA, 'npm/node_modules/@openai/codex/bin/codex.js')] : []
  const p = spawnSync(win ? process.execPath : 'codex', [...prefix, '-a','never','exec','--model','gpt-6-luna',
    '--sandbox','read-only','--ephemeral','--json','-'], { input: instructions, cwd: workerData.lane.root,
    encoding: 'utf8', timeout: 90000, maxBuffer: 4000000 })
  if (p.status !== 0) throw Error('Builder session failed')
  const events = p.stdout.trim().split(/\r?\n/).map(s => JSON.parse(s))
  const items = events.filter(e => e.type === 'item.completed').map(e => e.item)
  assert.ok(items.every(i => ['agent_message','reasoning'].includes(i.type)), 'Unexpected tool')
  const usage = events.findLast(e => e.type === 'turn.completed')?.usage
  const tokens = usage?.input_tokens + usage?.output_tokens
  let plan
  try { plan = JSON.parse(items.findLast(i => i.type === 'agent_message').text) }
  catch { throw Error('Invalid builder output') }
  return { plan, tokens: Number.isSafeInteger(tokens) ? tokens : null }
}

if (!isMainThread) {
  const { lane, role, live } = workerData
  const packet = JSON.parse(regular(lane.root,fixture)).cases.find(c => c.code === 'MAP').packet
  const shape = expected[roles.indexOf(role)]
  const { plan, tokens } = live ? modelPlan(role,packet,shape) : { plan: shape, tokens: null }
  // No builder-supplied source is executed. Only a validated data plan is written.
  try { assert.deepEqual(plan, shape) } catch { throw Error('Projection contract rejected for ' + role) }
  const output = lane.paths[0]
  mkdirSync(join(lane.root,output.split('/')[0],'src'), { recursive:true })
  writeFileSync(join(lane.root,output), JSON.stringify(plan), { flag:'wx' })
  parentPort.postMessage({ role, tokens })
}

function dispatch(lane,role,live) {
  return new Promise((resolve,reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { role,lane,live } })
    let reply
    w.once('message', r => { reply = r })
    w.once('error',reject)
    w.once('exit',code => code === 0 && reply ? resolve(reply) : reject(Error('Writer failed')))
  })
}

export async function pilot(parallel, live = false, check) {
  const start = performance.now()
  const home = mkdtempSync(join(tmpdir(),'jf-pair-'))
  const ports = []
  const servers = []
  let finished
  const probe = { lastFour:'1234', excluded:'fixture' }
  try {
    git(home,'clone','--bare','--no-local',source,'scratch.git')
    const repo = join(home,'scratch.git')
    const lanes = {}
    for (const [i,role] of roles.entries()) {
      const root = join(home,role)
      const branch = 'feature/pilot-' + i
      // Only inside the newly created temporary bare repository. Never attach to the user's repo.
      git(repo,'worktree','add','-b',branch,root,base)
      const server = createServer((req,res) => {
        if (!finished || req.method !== 'GET' || req.url !== '/probe') return res.writeHead(404).end()
        const [api,ui] = finished
        res.setHeader('Content-Type','application/json')
        res.end(JSON.stringify(i === 0 ? { [api.select]:probe[api.select] } : ui))
      })
      servers.push(server)
      ports.push(await listen(server))
      const prefix = 'jf_test_' + i + '_'
      lanes[role] = { root, branch, port:ports[i], paths:[i === 0 ? 'backend/src/projection.json' : 'frontend/src/render.json'],
        database:prefix+'db', redis:prefix+'redis', dependencies:prefix+'deps', artifacts:prefix+'out' }
    }
    const packet = { task:'TASK-049', moduleId:'REV-003', base, contract, lanes }
    const digest = sha(JSON.stringify(packet))
    audit(packet,digest,'start')
    const work = role => dispatch(lanes[role],role,live)
    const runs = parallel ? await Promise.allSettled(roles.map(work)) : []
    if (!parallel) for (const role of roles) runs.push({ status:'fulfilled',value:await work(role) })
    for (const run of runs) if (run.status === 'rejected') throw run.reason
    const outputs = audit(packet,digest,'finish')
    finished = roles.map((role,i) => {
      const path = lanes[role].paths[0]
      const data = regular(lanes[role].root,path)
      assert.equal(sha(data),outputs[role][path])
      const plan = JSON.parse(data)
      assert.deepEqual(plan,expected[i])
      return plan
    })
    assert.notEqual(ports[0],ports[1])
    const [record,ui] = await Promise.all(ports.map(async port => {
      const res = await fetch('http://127.0.0.1:'+port+'/probe',{ signal:AbortSignal.timeout(4000),redirect:'error' })
      assert.equal(res.status,200)
      return res.json()
    }))
    assert.deepEqual(record,{ lastFour:'1234' })
    assert.equal(record[ui.read],'1234')
    assert.equal(ui.render,'textContent')
    if (check) await check(packet,digest)
    const tokens = runs.map(r => r.value.tokens)
    return { parallel, live, ms:Math.ceil(performance.now()-start), tokens }
  } finally {
    await Promise.all(servers.map(server => new Promise(resolve => {
      server.close(resolve)
      server.closeAllConnections()
    })))
    rmSync(home,{ recursive:true,force:true,maxRetries:3 })
  }
}

if (isMainThread && process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const live = process.argv[2] === '--approved-codex-trials'
  const rows = []
  for (const parallel of [false,true,true,false]) {
    const row = await pilot(parallel,live)
    rows.push(row)
    console.log(JSON.stringify(row))
  }
  const total = parallel => rows.filter(r => r.parallel === parallel).reduce((sum,r)=>sum+r.ms,0)
  console.log('Elapsed savings percent', (100*(1-total(true)/total(false))).toFixed(2))
}
