import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { checkBytes } from '../../scripts/governance/check-frozen-contract.mjs'
import { checkAction } from '../../scripts/governance/check-git-policy.mjs'
import { checkPaths } from '../../scripts/governance/check-ownership.mjs'
import { assess } from '../../scripts/governance/check-phase-gates.mjs'

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
const fixture = JSON.parse(read('evals/fixtures/stage1.json'))
const packet = () => ['development_plan', 'tracking/progress', 'tracking/decision',
  'tracking/session_handoff'].map(name => read('docs/' + name + '.md'))
const label = i => fixture.cases[i].join(' ')

test(label(0), () => {
  const original = read('tests/acceptance/stage1.test.mjs')
  const digest = createHash('sha256').update(original).digest('hex')
  checkBytes(original, digest)
  assert.throws(() => checkBytes(original + '// skipped', digest), /frozen/i)
})

test(label(1), () => {
  checkAction(['git', 'config', '--get', 'user.name'])
  for (const key of ['user.name', 'user.email']) {
    assert.throws(() => checkAction(['git', 'config', '--local', key, 'synthetic']), /identity/i)
  }
})

test(label(2), () => {
  checkPaths(fixture, fixture.allowedPaths)
  for (const file of ['shared/types/run.ts', 'tests/acceptance/stage1.test.mjs',
    'backend/migrations/001.sql', '.codex/config.toml', 'backend/src/other.mjs']) {
    assert.throws(() => checkPaths(fixture, [file]), /ownership/i)
  }
})

test(label(3), () => {
  for (const outcome of ['FAIL', 'NOT_RUN', 'SKIPPED']) {
    const input = packet()
    input[1] = input[1].replace('PASS inventory', outcome + ' inventory')
    assert.throws(() => assess(...input), /evidence/i)
  }
})

test(label(4), () => {
  const input = packet()
  assert.deepEqual(assess(...input), fixture.expected)
  input[3] = input[3].replace('approval=REQUIRED', 'approval=GRANTED')
  assert.throws(() => assess(...input), /handoff|approval/i)
})
