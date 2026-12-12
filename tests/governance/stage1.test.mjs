import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkAction, checkGit } from '../../scripts/governance/check-git-policy.mjs'
import { checkPaths, checkTree } from '../../scripts/governance/check-ownership.mjs'
import { assess } from '../../scripts/governance/check-phase-gates.mjs'
import { checkFrozen } from '../../scripts/governance/check-frozen-contract.mjs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const read = path => readFileSync(root + path, 'utf8')
const policy = JSON.parse(read('evals/manifest.json'))
const input = ['development_plan', 'tracking/progress', 'tracking/decision',
  'tracking/session_handoff'].map(s => read('docs/' + s + '.md'))

test('TEST-047 candidate manifest cannot replace trusted blob even if it matches the index', () => {
  const git = (_, ref) => ref.startsWith('trusted:') ? 'approved bytes' : 'candidate bytes'
  assert.throws(() => checkFrozen(root, git, 'trusted', policy), /Frozen/)
})

test('TEST-048 no commands executed during identity or history screening', () => {
  for (const args of [
    ['git', '-c', 'user.name=fake', 'commit'], ['git', 'config', 'set', 'user.email', 'fake'],
    ['git', 'config', '--global', '--unset', 'user.name'], ['git', 'push', '--force-with-lease'],
    ['git', 'reset', '--hard'], ['git', 'commit', '--no-verify']
  ]) assert.throws(() => checkAction(args))
  checkAction(['git', 'status', '--short'])
})

test('TEST-048 reject mismatched effective committer independently of config', () => {
  const fake = (cmd, ...args) => {
    if (cmd === 'branch') return policy.branch
    if (cmd === 'remote') return policy.origin
    if (cmd === 'rev-parse') return policy.base
    if (cmd === 'config') return args[1] === 'user.name' ? 'Owner' : 'owner@example.invalid'
    if (cmd === 'var') return args[0] === 'GIT_AUTHOR_IDENT' ? 'Owner <owner@example.invalid> 0 +0000' : 'Other'
    return 'Owner <owner@example.invalid>'
  }
  assert.throws(() => checkGit(fake, 'trusted', policy), /Effective identity/)
})

test('TEST-049 exact allowlist rejects aliases, traversal and protected paths even on overlap', () => {
  checkPaths(policy, policy.allowedPaths)
  for (const file of ['../other', 'shared/types/a.ts', 'shared\\types\\a.ts', 'C:/file', '/file',
    'tests/acceptance/test.mjs', 'AGENTS.md', 'folder/../file', '.github/workflows/test.yml']) {
    assert.throws(() => checkPaths({ ...policy, allowedPaths: [file] }, [file]), /Ownership/)
  }
  assert.throws(() => checkPaths(policy, ['docs/tracking/progress.md.bak']), /Ownership/)
})

for (const [name, index, before, after] of [
  ['missing evidence', 1, 'TEST-001 | Get-ChildItem', 'REMOVED | Get-ChildItem'],
  ['wrong totals', 1, '6/46 (13.04%)', '7/46 (15.22%)'],
  ['duplicate task', 1, 'TASK-002 | D', 'TASK-001 | D'],
  ['stale handoff', 3, 'SESSION-005', 'SESSION-004'],
  ['invalid task status', 1, 'Yes | VERIFIED', 'Yes | DONE'],
  ['unauthorized gate', 1, 'GATE-002 | NOT_PASSED', 'GATE-002 | PASSED'],
  ['reopened task', 1, 'Yes | VERIFIED', 'Yes | NEEDS_REVISION'],
  ['wrong resume point', 3, 'next=TASK-007', 'next=TASK-008'],
  ['deferred activation', 1, '| DEFERRED |', '| VERIFIED |'],
  ['dangling test', 1, 'VERIFIED | TEST-002', 'VERIFIED | TEST-999']
]) {
  test('TEST-050 / TEST-051 reject ' + name, () => {
    const changed = [...input]
    assert.ok(changed[index].includes(before), 'fixture pattern unavailable')
    changed[index] = changed[index].replace(before, after)
    assert.throws(() => assess(...changed))
  })
}

test('TEST-050 a VERIFIED workflow claim cannot conceal a mandatory failure', () => {
  const verified = input[1].replace('IMPLEMENTED | GATE-019 | NOT_PASSED', 'VERIFIED | GATE-019 | PASSED')
  assert.ok(verified.includes('VERIFIED | GATE-019 | PASSED'))
  for (let i = 47; i <= 51; i++) {
    const key = 'TEST-0' + i + ' | PASS'
    assert.ok(verified.includes(key))
    const failed = verified.replace(key, 'TEST-0' + i + ' | FAIL')
    assert.throws(() => assess(input[0], failed, input[2], input[3]), /evidence/)
  }
})

for (const source of ['index', 'files', 'untracked', 'ignored', 'history']) {
  test('TEST-049 protected rename or addition rejected from ' + source, () => {
    function git(cmd, ...args) {
      if (cmd === 'rev-list') return 'abc'
      const channel = cmd === 'ls-files' ? (args.includes('--ignored') ? 'ignored' : 'untracked')
        : args.includes('--cached') ? 'index' : args.includes('abc^') ? 'history' : 'files'
      return channel === source ? 'shared/bad.ts\0docs/tracking/progress.md\0' : ''
    }
    assert.throws(() => checkTree(root, git, 'trusted', { ...policy, localOnly: {} }), /Ownership/)
  })
}
