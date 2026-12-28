import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { lstatSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkBytes, regular } from './governance/check-frozen-contract.mjs'
import { checkGit } from './governance/check-git-policy.mjs'
import { checkTree } from './governance/check-ownership.mjs'

// TASK-051 is a two-checkpoint release. Never derive trust from a candidate manifest.
const anchor = '4e6195a6611f4dcb05a712d78dbebb04d9236a80'
const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const run = (command, args, output = 'pipe') => execFileSync(command, args,
  { cwd: root, timeout: 60000, stdio: ['ignore', output, 'pipe'], maxBuffer: 8 * 1024 * 1024 })
const git = (...args) => run('git', ['--no-lazy-fetch', '--no-replace-objects', ...args])
const value = (...args) => git(...args).toString().trim()
const list = (...args) => git(...args).toString().split('\0').filter(Boolean)
const read = name => regular(root, name).toString().replaceAll('\r\n', '\n')

export function verifyLocal(policy, readFile) {
  for (const [name, hash] of Object.entries(policy.originals)) checkBytes(readFile(name), hash)
  for (const [name, hash] of Object.entries(policy.patches)) {
    const bytes = readFile(name)
    if (bytes !== undefined) checkBytes(bytes, hash)
  }
  return Object.keys(policy.originals).length
}

export function verifyDelta(policy, rows) {
  assert.deepEqual(rows.map(([name]) => name).sort(), [...policy.allowedPaths].sort())
  for (const [, mode] of rows) assert.equal(mode, '100644')
}

export function verifyTracking(progress, decisions, handoff) {
  const [original, oldDecisions] = ['progress', 'decision'].map(name =>
    git('show', anchor + ':docs/tracking/' + name + '.md').toString())
  for (const [doc, count] of [[progress, 10], [decisions, 5], [handoff, 11]]) {
    const headings = Array.from(doc.matchAll(/^## (\d+)\. /gm), m => +m[1])
    assert.deepEqual(headings, Array.from({ length: count }, (_, i) => i + 1))
  }
  // Preserve all product rows, historical workflow evidence and prior session records.
  const body = doc => doc.slice(doc.indexOf('## 2. Status'), doc.indexOf('### REV-005 installation'))
  assert.equal(body(progress), body(original))
  for (const [before, now, section] of [[original, progress, '## 10. Progress changelog'],
    [oldDecisions, decisions, '## 5. Superseded']]) {
    assert.ok(now.includes(before.slice(before.indexOf(section)).trimEnd()))
  }
  const stable = (doc, pattern) => doc.split('\n').filter(line => pattern.test(line))
  const priorDecisions = /^\| DEC-0(?:0\d|1\d|2[0-6]) \|/
  assert.deepEqual(stable(decisions, priorDecisions), stable(oldDecisions, priorDecisions))
  assert.equal(stable(decisions, /^\| DEC-027 \|/).length, 1)
  assert.equal(stable(decisions, /^\| DEC-028 \|/).length, 1)
  const task = stable(progress, /^\| TASK-051 \|/)
  assert.equal(task.length, 1)
  assert.match(decisions, /^\| DEC-027 \| Future workflow baseline \| ACCEPTED \|/m)
  assert.match(decisions, /^\| DEC-028 \| Revision publication \| ACCEPTED \|/m)
  assert.match(progress, /^\| TASK-051 \| (?:IMPLEMENTED \| GATE-023 \| NOT_PASSED|VERIFIED \| GATE-023 \| PASSED) \|$/m)
  const passed = task[0] === '| TASK-051 | VERIFIED | GATE-023 | PASSED |'
  for (const id of [120, 121, 122]) {
    const rows = stable(progress, new RegExp('^\\| TEST-' + id + ' \\|'))
    assert.equal(rows.length, 1)
    const fields = rows[0].split('|')
    assert.equal(fields.length, 5)
    assert.equal(fields[3].trim(), passed ? 'PASS' : 'NOT_RUN')
    assert.equal(fields[4], '')
  }
  for (const doc of [progress, handoff]) assert.equal(doc.match(/SESSION-\d+/)?.[0], 'SESSION-014')
  assert.deepEqual(handoff.split('\n').filter(line => line.startsWith('Resume ')),
    ['Resume SESSION-014 TASK-051 gate=GATE-023 status=' + (passed ? 'PASSED' : 'NOT_PASSED')])
  return passed
}

const expectedFreeze = [
  '.env.example',
  'AGENTS.md',
  'docs/agentic/rev-006.json',
  'docs/development_plan.md',
  'docs/feasibility.md',
  'docs/hld.md',
  'docs/lld.md',
  'docs/performance.md',
  'docs/requirements.md',
  'docs/rev-005-review.md',
  'docs/security.md',
  'docs/tracking/decision.md',
  'docs/tracking/progress.md',
  'docs/tracking/session_handoff.md',
  'tests/revision.test.mjs'
]

function checkFreeze(paths) {
  assert.deepEqual([...paths].sort(), expectedFreeze)
}

function checkPrivate(policy, paths) {
  const local = new Set([...Object.keys(policy.originals), ...Object.keys(policy.patches)]
    .map(path => path.toLowerCase()))
  for (const path of paths) assert.ok(!local.has(path.toLowerCase()), 'Private path tracked')
}

function negativeControls(policy, progress, decisions, handoff) {
  assert.throws(() => checkFreeze([...expectedFreeze, 'scripts/hooks/events.mjs']))
  for (const name of ['MASTER_DEVELOPMENT_PROMPT.md', 'REV-005-specification.patch']) {
    assert.throws(() => checkPrivate(policy, [name]))
  }
  assert.throws(() => verifyTracking(progress,
    decisions + '\n| DEC-028 | Revision publication | PROPOSED |', handoff))
  const falsePass = progress.replace('| TASK-051 | VERIFIED | GATE-023 | PASSED |',
    '| TASK-051 | IMPLEMENTED | GATE-023 | NOT_PASSED |') + '\nprose | TASK-051 | VERIFIED |'
  assert.equal(verifyTracking(progress, decisions, handoff), true)
  assert.throws(() => verifyTracking(falsePass, decisions, handoff))
  assert.throws(() => verifyTracking(progress.replace(/^(\| TEST-120 .*?)\| PASS \|$/m,
    '$1| FAIL | PASS |'), decisions, handoff))
}

function verify(staged) {
  const policy = JSON.parse(git('show', anchor + ':docs/agentic/rev-006.json'))
  const prior = JSON.parse(git('show', policy.base + ':evals/manifest.json'))
  checkGit(git, anchor, policy)
  checkFreeze(list('diff', '--no-renames', '--name-only', '-z', policy.base, anchor))
  for (const ref of [policy.base, anchor, 'HEAD']) {
    checkPrivate(policy, list('ls-tree', '-rz', '--name-only', ref))
  }
  checkPrivate(policy, list('ls-files', '-z'))
  const head = value('rev-parse', 'HEAD')
  assert.equal(staged ? head : value('show', '-s', '--format=%P', head), anchor)
  if (!staged) git('diff', '--cached', '--exit-code', '--quiet', 'HEAD')
  git('diff', '--exit-code', '--quiet')
  git('diff', '--cached', '--check', anchor)
  const delta = list('diff', '--no-renames', '--cached', '--name-only', '-z', anchor)
  const entries = list('ls-files', '--stage', '-z').map(row => {
    const [, mode, hash, name] = row.match(/^(\d+) ([a-f0-9]+) 0\t(.+)$/)
    return [name, mode, hash]
  })
  verifyDelta(policy, entries.filter(([name]) => delta.includes(name)))
  assert.equal(delta.length, policy.allowedPaths.length)
  // Compare every tracked byte to the index, independently of status flags or clean filters.
  for (const [name, mode, hash] of entries) {
    assert.ok(['100644', '100755'].includes(mode))
    const bytes = regular(root, name)
    const blob = git('cat-file', 'blob', hash)
    const normalized = Buffer.from(bytes.toString('latin1').replaceAll('\r\n', '\n'), 'latin1')
    assert.ok(bytes.equals(blob) || normalized.equals(blob), 'Working copy drift: ' + name)
  }
  const localOnly = { ...policy.originals }
  const count = verifyLocal(policy, name => {
    if (!lstatSync(join(root, name), { throwIfNoEntry: false })) return undefined
    if (Object.hasOwn(policy.patches, name)) localOnly[name] = policy.patches[name]
    return regular(root, name)
  })
  checkTree(root, git, anchor, { ...policy, localOnly, protectedPaths: prior.protectedPaths })
  const docs = policy.allowedPaths.slice(0, 3).map(read)
  const passed = verifyTracking(...docs)
  if (passed) negativeControls(policy, ...docs)
  if (!staged) assert.ok(passed, 'Incomplete release evidence')
  for (const args of [
    ['--test', 'tests/revision.test.mjs', 'tests/stage2/stage2.test.mjs', 'tests/turn-activity.test.mjs'],
    ['scripts/evaluation/compare-baseline.mjs', 'docs/agentic/stage2-results.json']
  ]) run(process.execPath, args, 'inherit')
  console.log('REV-006', staged ? 'staged checks' : 'release checks', 'passed.',
    count, 'local originals.', entries.length, 'tracked files. Offline only.')
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    assert.ok(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--staged'))
    process.env.GIT_NO_LAZY_FETCH = '1'
    verify(process.argv[2] === '--staged')
  } catch (error) {
    console.error('REV-006 blocked:', error.code ?? error.name, error.stack?.match(/verify-revision\.mjs:\d+/)?.[0] ?? '')
    process.exitCode = 1
  }
}
