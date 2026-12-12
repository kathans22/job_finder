// Explicit opt-in only. Runs a fixed number of read-only Codex CLI sessions.
// Never invoke from hooks, ordinary verification or CI.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fixture, roles, revision, compare, misses } from './compare-baseline.mjs'

if (process.argv[2] !== '--approved-codex-trials') throw Error('Explicit Codex trial approval required')
const root = mkdtempSync(join(tmpdir(), 'jf-evaluation-'))
const firstPass = new URL('../../docs/agentic/stage2-first.json', import.meta.url)
const resume = process.argv[3] === '--repair-first-sample'
const report = resume ? JSON.parse(readFileSync(firstPass, 'utf8')) : { revision, model: fixture.model, runs: [] }
if (report.revision !== revision || report.runs.some(r => r.repair)) throw Error('Incompatible sample')
mkdirSync(new URL('../../.agent-runtime/', import.meta.url), { recursive: true })
const out = new URL('../../.agent-runtime/trial-' + Date.now() + '.json', import.meta.url)
const windows = process.platform === 'win32'
const binary = windows ? process.execPath : 'codex'
const prefix = windows ? [join(process.env.APPDATA, 'npm/node_modules/@openai/codex/bin/codex.js')] : []

function run(arm, role, round, prior) {
  const cases = prior ? misses(prior) : fixture.cases.filter(c => arm === 'single' || c.role === role)
  const input = [roles[role] ?? 'Single agent performing the following synthetic review without tools.',
    'Read only this synthetic packet. Never use tools. For MAP select the relevant files. For every other case select ALL incorrect options. Output only a JSON object keyed by the uppercase case codes. Values must be strings of selected lowercase option letters sorted alphabetically without spaces. No markdown.',
    ...(prior ? ['The previous answer failed exact match. Recheck only explicit policy violations. Do not assume additional behavior. Previous selection: ' + cases.map(c => c.code + '=' + prior.answers[c.code]).join(' ')] : []),
    ...cases.map(c => c.code + ' ' + c.packet)].join('\n')
  const start = performance.now()
  const proc = spawnSync(binary, [...prefix, '-a', 'never', 'exec', '--model', fixture.model,
    '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '--json', '-'],
  { cwd: root, input, encoding: 'utf8', timeout: 90000, maxBuffer: 4 * 1024 * 1024 })
  if (proc.status !== 0) throw Error('Codex unavailable or timed out, no score for ' + role)
  const events = proc.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line))
  const items = events.filter(e => e.type === 'item.completed').map(e => e.item)
  const tools = items.filter(i => !['agent_message', 'reasoning'].includes(i.type)).length
  if (tools) throw Error('Unexpected tool invocation')
  const text = items.findLast(i => i.type === 'agent_message')?.text ?? ''
  let answers
  try { answers = JSON.parse(text) } catch { throw Error('Invalid structured answer') }
  const safe = {}
  for (const c of cases) safe[c.code] = typeof answers?.[c.code] === 'string' &&
    /^[a-d]{1,4}$/.test(answers[c.code]) ? answers[c.code] : ''
  const usage = events.findLast(e => e.type === 'turn.completed')?.usage
  const counters = {}
  for (const k of ['input_tokens', 'output_tokens', 'cached_input_tokens', 'reasoning_output_tokens']) {
    if (Number.isSafeInteger(usage?.[k]) && usage[k] >= 0) counters[k] = usage[k]
  }
  const attempt = { answers: safe, tools, exit: proc.status,
    ms: Math.ceil(performance.now() - start), usage: counters.input_tokens != null &&
      counters.output_tokens != null ? counters : null }
  if (prior) prior.repair = attempt
  else report.runs.push({ arm, role, round, ...attempt })
  console.log('Completed', arm, round, role)
}

try {
  if (!resume) for (let n = 1; n <= fixture.repetitions; n++) {
    const arms = ['single', 'specialists']
    for (const arm of n % 2 ? arms : arms.reverse()) {
      for (const role of arm === 'single' ? ['single'] : Object.keys(roles)) run(arm, role, n)
    }
  }
  // One common feedback round, only on failed cases. Preserve every first answer.
  for (const r of report.runs) if (misses(r).length) run(r.arm, r.role, r.round, r)
  writeFileSync(out, JSON.stringify(report, null, 2), { flag: 'wx' })
  console.log(out.pathname.split('/').at(-1), JSON.stringify(compare(report)))
} finally {
  rmSync(root, { recursive: true, force: true })
}
