import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const load = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
export const fixture = JSON.parse(load('evals/fixtures/stage2.json'))
const expected = JSON.parse(load('tests/stage2/expected.json'))
export const roles = Object.fromEntries([...new Set(fixture.cases.map(c => c.role))].map(role => {
  const text = load('.codex/agents/' + role + '.toml').replaceAll('\r\n', '\n')
  const instructions = text.match(/developer_instructions = """\n([\s\S]+?)\n"""/)?.[1]
  assert.ok(instructions && text.startsWith('name = "' + role + '"'), 'Invalid role definition')
  return [role, instructions]
}))
export const revision = createHash('sha256').update(JSON.stringify([fixture, expected, roles])).digest('hex')

export function misses(run) {
  return fixture.cases.filter(c => Object.hasOwn(run.answers, c.code) && run.answers[c.code] !== expected[c.code])
}

export function compare(report) {
  assert.equal(report.revision, revision, 'Inputs changed since measurement')
  assert.equal(report.model, fixture.model)
  const totals = {}
  for (const arm of ['single', 'specialists']) {
    let first = 0, repairs = 0, passed = 0, elapsed = 0, tokens = 0, known = true
    const perCase = {}
    for (let round = 1; round <= fixture.repetitions; round++) {
      const runs = report.runs.filter(r => r.arm === arm && r.round === round)
      assert.deepEqual(runs.map(r => r.role).sort(), arm === 'single' ? ['single'] : Object.keys(roles).sort())
      for (const run of runs) {
        const failed = misses(run)
        if (run.repair) {
          repairs++
          assert.ok(failed.length)
          assert.deepEqual(Object.keys(run.repair.answers).sort(), failed.map(c => c.code).sort())
        }
        for (const attempt of run.repair ? [run, run.repair] : [run]) {
          assert.equal(attempt.tools, 0, 'Unexpected tool use')
          assert.equal(attempt.exit, 0)
          assert.ok(Number.isFinite(attempt.ms) && attempt.ms > 0)
          elapsed += attempt.ms
          if (attempt.usage) {
            for (const k of ['input_tokens', 'output_tokens']) {
              assert.ok(Number.isSafeInteger(attempt.usage[k]) && attempt.usage[k] >= 0)
              tokens += attempt.usage[k]
            }
          } else known = false
        }
        const cases = fixture.cases.filter(c => arm === 'single' || c.role === run.role)
        assert.deepEqual(Object.keys(run.answers).sort(), cases.map(c => c.code).sort())
        for (const c of cases) {
          first += Number(run.answers[c.code] === expected[c.code])
          const hit = Number((run.repair?.answers[c.code] ?? run.answers[c.code]) === expected[c.code])
          passed += hit
          perCase[c.id] = (perCase[c.id] || 0) + hit
        }
      }
    }
    totals[arm] = { first, repairs, passed, perCase, elapsed, tokens: known ? tokens : null }
  }
  assert.equal(report.runs.length, fixture.repetitions * (1 + Object.keys(roles).length))
  assert.ok(totals.specialists.passed >= totals.single.passed, 'Comparative regression')
  for (const c of fixture.cases) {
    assert.equal(totals.specialists.perCase[c.id], fixture.repetitions, 'Specialist missed ' + c.id)
  }
  return totals
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(compare(JSON.parse(readFileSync(process.argv[2], 'utf8'))), null, 2))
}
