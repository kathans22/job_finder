import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync, renameSync, readFileSync } from 'node:fs'
import { audit, freeze, git, learningReady } from '../scripts/parallel.mjs'
import { pilot } from '../scripts/pilot.mjs'
import { sha } from '../scripts/governance/check-frozen-contract.mjs'

test('TEST-058 to TEST-062 isolated worktrees and real loopback fixture', async () => {
  const row = await pilot(true,false,async (packet,digest) => {
    const { backend_builder:a, frontend_builder:b } = packet.lanes
    const change = (key,value) => {
      const copy = structuredClone(packet)
      copy.lanes.backend_builder[key] = value
      return copy
    }
    const hash = p => sha(JSON.stringify(p))
    const other = change('branch','feature/other')
    assert.throws(()=>audit(other,digest,'finish'),/Packet drift/)
    assert.throws(()=>audit(other,hash(other),'finish'),/Branch drift/)
    assert.throws(()=>audit(packet,digest,'start'),/Dirty/)
    for (const key of ['root','branch','port','database','dependencies','artifacts','redis']) {
      const same = change(key,b[key])
      assert.throws(()=>freeze(same,hash(same)),/Overlapping/)
    }
    for (const file of ['backend/src/../outside','shared/x','frontend/src/render.json',
      'backend/src/NUL.txt','backend/src/Case.','backend/src/sub\\file','backend/src/../.env']) {
      const next = change('paths',[file])
      assert.throws(()=>freeze(next,hash(next)))
    }
    const original = join(a.root,a.paths[0])
    const outside = join(a.root,'unassigned.txt')
    renameSync(original,outside)
    assert.throws(()=>audit(packet,digest,'finish'),/Unassigned/)
    renameSync(outside,original)
    const file = Object.keys(packet.contract)[0]
    const contractPath = join(a.root,file)
    const before = readFileSync(contractPath)
    writeFileSync(contractPath,'{}\n')
    assert.throws(()=>audit(packet,digest,'finish'),/Contract bytes/)
    git(a.root,'add','--',file)
    writeFileSync(contractPath,before)
    assert.throws(()=>audit(packet,digest,'finish'),/Staged contract/)
  })
  assert.ok(row.parallel && !row.live && row.ms > 0)
})

test('TEST-064 proposal remains inactive without matching evidence and approval', () => {
  const candidate = { id:'LESSON-002', revision:sha('candidate'), evaluation:'PASS',
    evidence:sha('paired measurements'), criticalFindings:0 }
  const approval = { decision:'ACCEPTED',lesson:candidate.id,revision:candidate.revision,evidence:candidate.evidence }
  assert.equal(learningReady(candidate,approval),true)
  assert.equal(learningReady(candidate),false)
  for (const patch of [{decision:'PROPOSED'},{lesson:'LESSON-003'},{revision:sha('old')},{evidence:''}]) {
    assert.equal(learningReady(candidate,{...approval,...patch}),false)
  }
  for (const patch of [{evaluation:'FAIL'},{evaluation:'NOT_RUN'},{criticalFindings:1}]) {
    assert.equal(learningReady({...candidate,...patch},approval),false)
  }
})
