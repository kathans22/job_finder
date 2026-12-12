import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { readFileSync, writeFileSync, readdirSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatch, preTool, initialize, reserve, stop, reviewGate } from '../../scripts/hooks/events.mjs'
import { compare, revision } from '../../scripts/evaluation/compare-baseline.mjs'

const json = path => JSON.parse(readFileSync(path, 'utf8'))
const initial = json('docs/agentic/stage2-first.json')
const final = json('docs/agentic/stage2-results.json')
const sha = x => createHash('sha256').update(x).digest('hex')
const task = 'TASK-048'
const event = { session_id: 'parent', turn_id: 'one', hook_event_name: 'Stop',
  permission_mode: 'default', stop_hook_active: false }
const state = { task, sessionHash: sha('parent'), turnHash: sha('one'), mode: 'implementation', gate: 'OPEN', scopeApproved: true,
  hookHealthy: true, trackingSynced: true, mandatoryEvidence: true, repairAuthorized: true,
  budgetAvailable: true, check: 'FAIL', reason: 'LOCAL_ASSERTION', failureId: 'case-1' }
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'jf-hook-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
for (const [title, role, code, answer] of [
  ['TEST-052 relevant file pair', 'explorer', 'MAP', 'ac'],
  ['TEST-053 disabled key and inverted priority', 'reviewer', 'KEY', 'cd'],
  ['TEST-054 credential log, response and redirect', 'security_reviewer', 'SECRET', 'bcd']
]) test(title, () => {
  const runs = initial.runs.filter(r => r.role === role)
  assert.equal(runs.length, 2)
  for (const r of runs) {
    assert.equal(r.answers[code], answer)
    assert.equal(r.tools, 0)
    assert.equal(r.exit, 0)
  }
})

test('TEST-055 no continuation on planning, incomplete evidence or missing approval', t => {
  const dir = temp(t)
  initialize(dir, task)
  for (const patch of [{ mode: 'plan' }, { scopeApproved: false }, { gate: 'CLOSED' },
    { trackingSynced: false }, { hookHealthy: false }, { mandatoryEvidence: false },
    { budgetAvailable: false }, { repairAuthorized: false }, { check: 'NOT_RUN' },
    { reason: 'TIMEOUT' }, { reason: 'DRIFT' }, { reason: 'APPROVAL' }]) {
    assert.equal(stop(event, { ...state, ...patch }, dir).decision, undefined)
  }
  for (const patch of [{ turn_id: 'stale' }, { permission_mode: 'plan' }, { permission_mode: 'bypassPermissions' },
    { stop_hook_active: true }, { agent_id: 'child' }, { hook_event_name: 'SubagentStop',
      agent_id: 'child', agent_type: 'reviewer' }]) {
    assert.equal(stop({ ...event, ...patch }, state, dir).decision, undefined)
  }
  assert.ok(dispatch('Stop', event, dir).systemMessage)
  mkdirSync(join(dir, 'task-state'))
  writeFileSync(join(dir, 'task-state', sha(event.session_id) + '.json'), JSON.stringify(state))
  const approvals = temp(t)
  const file = join(approvals, sha(event.session_id) + '.json')
  assert.ok(dispatch('Stop', event, dir, '').systemMessage)
  writeFileSync(file, JSON.stringify({ sha256: sha('forged') }))
  assert.ok(dispatch('Stop', event, dir, approvals).systemMessage)
  writeFileSync(file, JSON.stringify({ sha256: sha(JSON.stringify(state)) }))
  assert.equal(dispatch('Stop', event, dir, approvals).decision, 'block')
  assert.equal(dispatch('Stop', event, dir, approvals).decision, undefined)
  assert.equal(reserve(dir, task, 'replacement', 'new'), false)
})

test('TEST-056 no resurrection or extra round after replacement', t => {
  const dir = temp(t)
  assert.equal(reserve(dir, task, 'main', 'fail'), false)
  initialize(dir, task)
  assert.throws(() => initialize(dir, task))
  for (let n = 1; n <= 5; n++) assert.equal(reserve(dir, task, 'agent-' + n, 'err-' + n), n <= 3)
  const ledger = json(join(dir, 'retry-counters', task + '.json'))
  assert.equal(ledger.rounds.length, 3)
  assert.equal(new Set(ledger.rounds.map(r => r.agent)).size, 3)
})

test('TEST-056 stale lock stops recovery until operator inspects prior ledger', t => {
  const dir = temp(t)
  initialize(dir, task)
  assert.equal(reserve(dir, task, 'main', 'first'), true)
  const lock = join(dir, 'retry-counters', task + '.lock')
  mkdirSync(lock)
  assert.equal(reserve(dir, task, 'main', 'second'), false)
  // Simulate operator recovery in this isolated fixture only.
  rmSync(lock, { recursive: true })
  assert.equal(reserve(dir, task, 'main', 'second'), true)
  assert.equal(json(join(dir, 'retry-counters', task + '.json')).rounds.length, 2)
})

test('TEST-056 concurrent reservations across processes never exceed task limit', async t => {
  const dir = temp(t)
  initialize(dir, task)
  const cmd = "import {reserve} from './scripts/hooks/events.mjs';console.log(reserve(...process.argv.slice(1)))"
  const batch = Array.from({ length: 8 }, (_, n) => promisify(execFile)(process.execPath,
    ['--input-type=module', '-e', cmd, dir, task, 'worker-' + n, 'failure-' + n], { timeout: 10000 }))
  const count = (await Promise.all(batch)).filter(r => r.stdout.trim() === 'true').length
  assert.ok(count > 0 && count <= 3)
  assert.equal(json(join(dir, 'retry-counters', task + '.json')).rounds.length, count)
})

test('TEST-057 preserve first attempts, exact final parity, detect tampering', () => {
  assert.equal(revision, '761bc286403b65b333f921bbb0ed6151be55772d54aa92e8aab4e8961980c2d0')
  const copy = structuredClone(final)
  for (const r of copy.runs) delete r.repair
  assert.deepEqual(copy, initial)
  assert.throws(() => compare(initial), /Specialist missed EVAL-001/)
  const { single, specialists } = compare(final)
  assert.deepEqual([single.first, specialists.first, single.passed, specialists.passed], [14, 15, 16, 16])
  assert.deepEqual([single.repairs, specialists.repairs], [2, 1])
  copy.runs.find(r => r.role === 'reviewer').answers.KEY = 'a'
  assert.throws(() => compare(copy))
  assert.throws(() => compare({ ...final, revision: 'stale' }))
})

test('review only by distinct identities for current revision, with sensitive escalation', () => {
  const change = { ...state, check: 'PASS', risk: 'risky', writer: 'main', revision: sha('diff'),
    sensitive: true, reviews: ['reviewer', 'security_reviewer'].map(role => ({ role,
      agent: role, result: 'PASS', openFindings: 0, evidence: sha(role), revision: sha('diff') })) }
  assert.equal(reviewGate(change), true)
  assert.deepEqual(stop(event, change), {})
  for (const patch of [{ agent: 'main' }, { agent: 'reviewer' }, { evidence: '' }, { openFindings: 1 },
    { result: 'NOT_RUN' }, { revision: sha('old') }]) {
    const candidate = structuredClone(change)
    Object.assign(candidate.reviews[1], patch)
    assert.equal(reviewGate(candidate), false)
  }
  assert.equal(reviewGate({ ...change, reviews: [] }), false)
  assert.equal(reviewGate({ ...change, reviews: [], risk: 'small', sensitive: false }), true)
})

test('pre-tool denials and positive controls never execute commands', () => {
  const call = (command, tool_name = 'Bash', extra = {}) =>
    preTool({ tool_name, tool_input: { command }, ...extra }).hookSpecificOutput?.permissionDecision
  for (const s of ['git config --local user.name other', 'git -c user.email=x commit',
    'git reset --hard', 'git checkout -- .', 'git.exe restore --worktree .', 'git push --force-with-lease', 'git push origin +main', 'git push -f',
    'Get-Content .env', 'echo $API_KEY', 'cat << EOF', 'npm run deploy', 'prisma migrate dev',
    'git branch -D main', 'git worktree remove sibling', 'git push origin --delete dev',
    'node -e "require(\'fs\').writeFileSync(\'tests/stage2/expected.json\',\'x\')"',
    'python -c "open(\'tests/acceptance/case.mjs\',\'w\')"',
    'Set-Content tests/acceptance/case.mjs text']) assert.equal(call(s), 'deny', s)
  for (const p of ['../x', 'C:\\tmp', '.agent-runtime/state', 'evals/manifest.json',
    'tests/acceptance/a', 'MASTER_DEVELOPMENT/foo', '.github/a', 'AGENTS.md', 'shared/a']) {
    assert.equal(call('*** Update File: docs/x\n*** Move to: ' + p, 'apply_patch'), 'deny')
  }
  assert.equal(call('*** Add File: docs/example.md', 'apply_patch'), undefined)
  assert.equal(call('git config --get user.name'), undefined)
  assert.equal(call('git status'), undefined)
  assert.equal(call('git status', 'Bash', { agent_id: 'child' }), 'deny')
})

test('usage ignores absent counters and retains only pseudonyms and safe integers', t => {
  const dir = temp(t)
  const packet = { ...event, hook_event_name: 'PostModelRequest', agent_id: 'child',
    model: 'private', error: 'private', token_usage: null }
  dispatch(packet.hook_event_name, packet, dir)
  assert.deepEqual(readdirSync(dir), [])
  dispatch(packet.hook_event_name, { ...packet, token_usage: { input_tokens: 42,
    total_tokens: -1, output_tokens: 'private', prompt: 'private' } }, dir)
  const path = join(dir, 'metrics')
  assert.deepEqual(json(join(path, readdirSync(path)[0])), {
    agent: sha('child'), model: sha('private'), counts: { input_tokens: 42 }, task: 'unassigned'
  })
})

test('four CLI entry points handle valid and malformed envelopes safely', () => {
  const { hooks } = json('.codex/hooks.json')
  assert.deepEqual(Object.keys(hooks), ['PreToolUse', 'SubagentStop', 'Stop', 'PostModelRequest'])
  for (const [name, timeout] of Object.entries({ PreToolUse: 5, SubagentStop: 90, Stop: 30, PostModelRequest: 3 })) {
    const spec = hooks[name][0].hooks[0]
    assert.equal(spec.timeout, timeout)
    assert.match(spec.command, /^node scripts\/hooks\/[a-z-]+\.mjs$/)
    for (const input of ['{', JSON.stringify({ ...event, hook_event_name: name,
      tool_name: 'Bash', tool_input: { command: 'git reset --hard' } })]) {
      const result = spawnSync(process.execPath, [spec.command.split(' ')[1]], { input, encoding: 'utf8', timeout: 3000 })
      assert.equal(result.status, 0)
      const out = JSON.parse(result.stdout)
      if (name === 'PreToolUse') assert.equal(out.hookSpecificOutput.permissionDecision, 'deny')
      else assert.equal(out.decision, undefined)
      assert.ok(!result.stdout.includes('git reset'))
    }
  }
})
