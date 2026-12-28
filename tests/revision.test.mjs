import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sha } from '../scripts/governance/check-frozen-contract.mjs'
import { checkPaths } from '../scripts/governance/check-ownership.mjs'
import { verifyLocal, verifyTracking, verifyDelta } from '../scripts/verify-revision.mjs'

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const policy = JSON.parse(read('docs/agentic/rev-006.json'))
const docs = policy.allowedPaths.slice(0, 3).map(read)
const fixture = { originals: { guide: sha('A'), master: sha('B') }, patches: { patch: sha('C') } }
const files = { guide: 'A', master: 'B' }

test('TEST-120 local source collection is mandatory and patches are optional but immutable', () => {
  assert.equal(verifyLocal(fixture, name => files[name]), 2)
  assert.equal(verifyLocal(fixture, name => ({ ...files, patch: 'C' })[name]), 2)
  for (const sample of [{}, { guide: 'A' }, { ...files, master: 'X' }, { ...files, patch: 'X' }]) {
    assert.throws(() => verifyLocal(fixture, name => sample[name]))
  }
})

test('TEST-121 enforce exact path set, normal modes, no unrelated or local files', () => {
  const rows = policy.allowedPaths.map(path => [path, '100644'])
  verifyDelta(policy, rows)
  for (const path of ['scripts/hooks/events.mjs', 'MASTER_DEVELOPMENT/README.md',
    'REV-005-specification.patch', 'docs/../.env', 'tests/revision.test.mjs']) {
    assert.throws(() => verifyDelta(policy, [...rows, [path, '100644']]))
    assert.throws(() => checkPaths({ ...policy, protectedPaths: [] }, [path]))
  }
  assert.throws(() => verifyDelta(policy, rows.slice(1)))
  assert.throws(() => verifyDelta(policy, [[rows[0][0], '120000'], ...rows.slice(1)]))
})

test('TEST-122 approval, source evidence, session and release boundary must agree', () => {
  verifyTracking(...docs)
  for (const [index, before, after] of [
    [0, '| PH-00 | VERIFIED | 6/6', '| PH-00 | VERIFIED | 5/6'],
    [0, '| PH-01 | NOT_STARTED', '| PH-01 | VERIFIED'],
    [0, '| TASK-049 | NOT_STARTED', '| TASK-049 | VERIFIED'],
    [0, '| TEST-067 | Live activation | PASS |', '| TEST-067 | Live activation | FAIL |'],
    [0, '| SP-001 |', '| SP-999 |'],
    [1, '| DEC-027 | Future workflow baseline | ACCEPTED |', '| DEC-027 | Future workflow baseline | PROPOSED |'],
    [2, 'Resume SESSION-014', 'Resume SESSION-011']
  ]) {
    const changed = docs.slice()
    changed[index] = docs[index].replace(before, after)
    assert.notEqual(changed[index], docs[index])
    assert.throws(() => verifyTracking(...changed))
  }
})
