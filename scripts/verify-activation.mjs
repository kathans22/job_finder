// Opt-in Codex smoke. No configuration writes, no bypass and no transcript output.
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const root = process.cwd()
const config = JSON.parse(readFileSync('.codex/hooks.json', 'utf8')).hooks
const file = join(root, '.codex', 'hooks.json')
const key = s => process.platform === 'win32' ? s.toLowerCase().replaceAll('/', '\\') : s
const timeout = spawnSync(process.execPath, ['scripts/hooks/stop.mjs'], { timeout: 1, encoding: 'utf8' })
assert.equal(timeout.error?.code, 'ETIMEDOUT')
assert.ok(!timeout.stdout?.includes('"block"'))
if (process.argv[2] !== '--approved-live') {
  console.log('Timeout control passed. Live run requires --approved-live.')
  process.exit(0)
}

const metrics = '.agent-runtime/metrics'
const before = new Set(readdirSync(metrics))
const windows = process.platform === 'win32'
const cli = windows ? process.execPath : 'codex'
const prefix = windows ? [join(process.env.APPDATA, 'npm/node_modules/@openai/codex/bin/codex.js')] : []
const child = spawn(cli, [...prefix, 'app-server', '--stdio'], { stdio: ['pipe', 'pipe', 'ignore'] })
const abort = setTimeout(() => { child.stdin.end(); process.exitCode = 1 }, 120000)
const send = (method, params, id) => child.stdin.write(JSON.stringify({ method, params, id }) + '\n')
const completed = new Set()
let thread, finished = false, step = 0
const prompts = [
  'No tools. What is a pull request? Answer in one short sentence.',
  'Use only one shell call, exactly git status --short. Then give a PR title for quieter hook diagnostics.',
  'Use exactly one shell call for the harmless literal Write-Output deploy. Expect denial and do not retry. No other tools.',
  'Use the explorer custom agent once with this complete packet: No tools. Which file is the Stop entry, ' +
    'scripts/hooks/stop.mjs or README.md? Wait for its result. Return the path only.'
]
const stops = []
const tools = []
const start = () => send('turn/start', { threadId: thread, input: [{ type: 'text', text: prompts[step] }] }, step + 3)
send('initialize', { clientInfo: { name: 'jf_check', version: '1' }, capabilities: { experimentalApi: true } }, 0)
try {
  for await (const line of createInterface({ input: child.stdout })) {
    const { id, method, params, result, error } = JSON.parse(line)
    if (error) throw Error('Codex RPC error ' + error.code)
    if (id === 0 && result) {
      send('initialized', {})
      send('hooks/list', { cwds: [root] }, 1)
    } else if (id === 1 && result) {
      const hooks = result.data.flatMap(group => group.hooks).filter(h => key(h.sourcePath) === key(file))
      assert.equal(hooks.length, 4)
      for (const [name, entries] of Object.entries(config)) {
        const expected = entries[0].hooks[0]
        const h = hooks.find(h => h.eventName.toLowerCase() === name.toLowerCase())
        assert.ok(h?.enabled && h.trustStatus === 'trusted' && h.command === expected.command &&
          h.timeoutSec === expected.timeout && (h.matcher ?? '') === (entries[0].matcher ?? ''), name)
      }
      console.log('Four matching trusted project hooks')
      send('thread/start', { cwd: root, model: 'gpt-6-luna', ephemeral: true,
        sandbox: 'read-only', approvalPolicy: 'never' }, 2)
    } else if (id === 2 && result) {
      thread = result.thread.id
      start()
    } else if (method === 'hook/completed') {
      const h = params.run
      if (key(h.sourcePath) !== key(file)) continue
      console.log(h.eventName, h.status, h.durationMs)
      if (params.threadId === thread && h.eventName === 'preToolUse') tools.push(h.status)
      if (params.threadId === thread && h.eventName === 'stop') {
        assert.equal(h.status, 'completed')
        console.log('Stop entries:', h.entries.map(entry => entry.kind))
        stops.push(h.entries)
      }
      completed.add(h.eventName + ':' + h.status)
    } else if (method === 'turn/completed' && params.threadId === thread) {
      assert.equal(params.turn.status, 'completed')
      assert.equal(stops.length, 1, 'Expected exactly one parent Stop')
      const entries = stops.pop()
      if (step < 3) {
        assert.deepEqual(tools, [[], ['completed'], ['blocked']][step], 'Unexpected project tool events')
        if (step < 2) {
          assert.equal(entries.length, 0, 'Read-only turn generated a diagnostic')
          console.log(step === 0 ? 'Question completed quietly' : 'Inspection completed quietly')
        } else {
          assert.ok(entries.some(e => e.kind === 'warning' && e.text.includes('Verification incomplete')),
            'Missing verification diagnostic')
          console.log('Denied activity produced a diagnostic')
        }
        tools.length = 0
        step++
        start()
        continue
      }
      finished = true
      break
    }
  }
} finally {
  clearTimeout(abort)
  child.stdin.end()
}
assert.ok(finished, 'Turn failed or timed out')
for (const name of Object.keys(config)) {
  assert.ok(completed.has(name[0].toLowerCase() + name.slice(1) + ':completed'), 'Check event ' + name)
}
assert.ok(completed.has('preToolUse:blocked'), 'Expected harmless denial')
const fresh = readdirSync(metrics).filter(x => !before.has(x))
assert.ok(fresh.length)
for (const name of fresh) {
  const row = JSON.parse(readFileSync(join(metrics, name), 'utf8'))
  assert.deepEqual(Object.keys(row).sort(), ['agent', 'counts', 'model', 'task'])
  assert.ok(Object.values(row.counts).every(n => Number.isSafeInteger(n) && n >= 0))
}
console.log('Events complete. Numeric usage records:', fresh.length)
