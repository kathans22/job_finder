import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from '../../scripts/governance/validate-tracking.mjs'
import { readRegisters } from '../../scripts/governance/check-tracking-gates.mjs'

const input=readRegisters()
test('canonical records pass and deferred requirements stay outside totals',()=>{
  const before=JSON.stringify(input)
  const report=validate(input)
  assert.equal(report.functions.length,46)
  assert.ok(report.functions.every(([id])=>id.startsWith('TASK-')))
  assert.equal(JSON.stringify(input),before)
})

const cases=[
  ['duplicate task','progress',/\| TASK-002 \| D /,'| TASK-001 | D '],
  ['missing handoff section','session_handoff','## 5.','## 50.'],
  ['dangling decision','progress','REQ-001 | DEC-001 | Yes','REQ-001 | DEC-999 | Yes'],
  ['dangling rule','decision','BR-001 | REQ-003','BR-001 | REQ-999'],
  ['wrong counts','progress','6/6 | 100%','5/6 | 100%'],
  ['wrong module progress','progress','MOD-01.01 | 5/5','MOD-01.01 | 4/5'],
  ['missing evidence','progress',/^\| TEST-007 .*$/m,''],
  ['unauthorized gate','progress','GATE-001 | PASSED | REV-005','GATE-001 | PASSED | Not approved'],
  ['deferred promotion','progress',/^(\| FUT-001 .*)DEFERRED/m,'$1VERIFIED'],
  ['revision invalidation','progress','## 8. Requirement revisions','## 8. Requirement revisions\nInvalidate TASK-007 under REV-006'],
  ['stale handoff','session_handoff',/SESSION-\d{3}/,'SESSION-000'],
  ['missing current task','session_handoff','Current task TASK-','Current task BAD-'],
  ['invalid status','progress','Yes | VERIFIED | TEST-007','Yes | INVALID | TEST-007'],
  ['unresolved reference','session_handoff','## 10.','## 10. REV-999 ']
]
for(const [name,file,pattern,change] of cases)test(name,()=>{
  const altered=input[file].replace(pattern,change)
  assert.notEqual(altered,input[file])
  assert.throws(()=>validate({...input,[file]:altered}))
})

const grant='Authority | SESSION-016 | Owner | MOD-01.01 | APPROVED'
for (const text of ['Not '+grant, '> '+grant, 'Owner authorized MOD-01.01 implementation',
    grant.replace('016','999'),grant.replace('APPROVED','REVOKED')]) {
  test('false approval rejected: '+text,()=>{
    assert.ok(input.progress.includes(grant) && input.decision.includes(grant))
    assert.throws(()=>validate({...input,progress:input.progress.replace(grant,text),
      decision:input.decision.replace(grant,text)}))
  })
}
test('synchronized deferred deletion rejected',()=>{
  const drop=s=>s.replace(/^\| FUT-007 .*$/m,'')
  assert.throws(()=>validate({...input,progress:drop(input.progress),requirements:drop(input.requirements)}))
})
test('archived workflow omission rejected',()=>{
  assert.throws(()=>validate({...input,progress:input.progress.replace(/^\| TASK-049 .*$/m,'')}))
})
for(const id of ['SP-999','FUT-999'])test('dangling '+id,()=>{
  assert.throws(()=>validate({...input,session_handoff:input.session_handoff+'\n'+id}))
})
