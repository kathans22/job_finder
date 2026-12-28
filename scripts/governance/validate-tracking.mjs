import { validateReferences } from './validate-references.mjs'
import { generateProgress } from './generate-progress.mjs'

export function validate(input){
  const {progress,decision,session_handoff:handoff,requirements,development_plan:plan}=input
  function check(ok,message){if(!ok) throw Error(message)}
  for(const [file,count] of [[progress,10],[decision,5],[handoff,11]]) {
    const headings=Array.from(file.matchAll(/^## (\d+)\. .+$/gm),m=>Number(m[1]))
    check(headings.length===count && headings.every((h,i)=>h===i+1),'missing or unordered sections')
  }
  function section(file,n){return file.split(/^## \d+\. .+$/m)[n]}
  function rows(file){
    return file.split(/\r?\n/).filter(l=>l.startsWith('| ')&&!l.startsWith('| -')).map(line=>{
      check(line.trimEnd().endsWith('|'),'unclosed table row')
      return line.trimEnd().slice(1,-1).split(/(?<!\\)\|/).map(s=>s.trim())
    })
  }
  function index(items,pattern,length,key=0){
    const map=new Map()
    for(const row of items.filter(r=>pattern.test(r[key]))){
      check(row.length===length && row.every(Boolean),'malformed row')
      check(!map.has(row[key]),'duplicate ID')
      map.set(row[key],row)
    }
    check(map.size>0,'empty register')
    return map
  }
  const p=rows(section(progress,3)), t=rows(section(progress,4)), d=rows(section(decision,1))
  const phases=index(p,/^PH-\d\d$/,8)
  const modules=index(p,/^MOD-\d\d\.\d\d$/,4)
  const tasks=index(t,/^TASK-\d{3}$/,11,3)
  const spec=index(rows(plan).filter(r=>r[0].startsWith('PH-')),/^TASK-\d{3}$/,9,3)
  const decisions=index(d,/^DEC-\d{3}$/,7)
  const rules=index(rows(section(decision,3)),/^BR-\d{3}$/,6)
  const req=index(rows(requirements).filter(r=>!r[0].startsWith("FUT-")),/^[A-Z]+-\d{3}$/,4)
  for(const [id,r] of index(rows(requirements),/^FUT-\d{3}$/,3))req.set(id,r)
  const evidence=rows(section(progress,6))
  const workflow=index(evidence,/^TASK-\d{3}$/,4)
  const deferred=index(rows(section(progress,5)),/^FUT-\d{3}$/,3)
  const gates=new Set(),tests=new Set(),sessionIds=new Set()
  const active=['NOT_STARTED','IN_PROGRESS','IMPLEMENTED','VERIFIED','BLOCKED','NEEDS_REVISION']
  const seq=n=>String(n).padStart(3,'0')
  const evidenceById=new Map()
  const definitions=new Set()
  for (const record of rows(requirements)) {
    if (!req.has(record[0]) || record[0].startsWith('FUT-')) continue
    for (const ref of record[3].match(/TASK-\d+/g)||[])check(tasks.has(ref)||workflow.has(ref),'unresolved requirement task')
  }
  for (const row of rows(section(progress,7))) if (/^BLK-/.test(row[0])) {
    check(!definitions.has(row[0]),'duplicate blocker')
    definitions.add(row[0])
  }
  for(const row of tasks.values())if(row[10]!=='—')check(definitions.has(row[10]),'missing blocker')
  for(const match of section(progress,8).matchAll(/^Invalidate (TASK-\d{3}) under (REV-\d{3})$/gm)){
    check(tasks.get(match[1])?.[8]==='NEEDS_REVISION','revision invalidates previous evidence')
  }
  for(const row of evidence) if(/^TEST-\d{3}$/.test(row[0])) {
    check(row.length===3||row.length===4,'malformed evidence')
    const previous=evidenceById.get(row[0])
    check(!previous||/^TEST-00[2-6]$/.test(row[0]),'duplicate evidence')
    evidenceById.set(row[0],row)
  }
  function inventory(map, prefix, first, last) {
    check(map.size===last-first+1,'wrong '+prefix+' inventory')
    for(let i=first;i<=last;i++)check(map.has(prefix+seq(i)),'missing '+prefix+' ID')
  }
  inventory(tasks,'TASK-',1,46)
  inventory(workflow,'TASK-',47,51)
  inventory(deferred,'FUT-',1,7)
  check(req.size===82 && modules.size===25 && phases.size===18,'approved scope mismatch')
  const approvals=new Set()
  for(const line of section(progress,10).split(/\r?\n/)){
    const id=line.match(/^\d{4}-\d\d-\d\d.*?• (SESSION-\d{3})\b/)?.[1]
    if(id)sessionIds.add(id)
  }
  // Structural corroboration only. Human authorization is checked separately.
  const records=doc=>doc.split(/\r?\n/).filter(line=>line.startsWith('Authority | '))
  const grants=records(section(progress,10))
  const decisionsLog=records(section(decision,5))
  check(grants.length===decisionsLog.length,'authority register mismatch')
  const previous=new Map()
  for(const [i,line] of grants.entries()){
    const match=/^Authority \| (SESSION-\d{3}) \| Owner \| (MOD-\d\d\.\d\d) \| (APPROVED|REVOKED)$/.exec(line)
    check(match && line===decisionsLog[i],'authority record mismatch')
    const [,session,mod,state]=match
    check(sessionIds.has(session)&&modules.has(mod)&&session>(previous.get(mod)||''),'invalid authority session')
    previous.set(mod,session)
    if(state==='APPROVED')approvals.add(mod)
    else approvals.delete(mod)
  }
  for(const row of tasks.values()){
    if(row[0]!=='PH-00' && ['IN_PROGRESS','IMPLEMENTED','VERIFIED'].includes(row[8]))
      check(approvals.has(row[1]),'unapproved module')
  }
  const latest=[...sessionIds].sort().at(-1)
  check(latest && section(progress,1).includes(latest) && section(handoff,1).trim().startsWith(latest+' '),'stale handoff')
  check(section(handoff,3).includes('Overall '+[...tasks.values()].filter(r=>r[8]==='VERIFIED').length+'/'+tasks.size),'stale handoff counts')
  const cursor=section(handoff,9).match(/^Current task (TASK-\d{3}) in (MOD-\d\d\.\d\d) • ([A-Z_]+)$/m)
  check(cursor && tasks.get(cursor[1])?.[1]===cursor[2] && tasks.get(cursor[1])[8]===cursor[3],'invalid resume point')
  const pending=[...tasks.values()].find(r=>r[7]==='Yes'&&r[8]!=='VERIFIED')
  check(!pending||cursor[1]===pending[3],'stale current task')
  for(const [id,row] of decisions){
    check(['PROPOSED','ACCEPTED','SUPERSEDED','DEPRECATED','REJECTED'].includes(row[2]),'invalid decision status')
    check(section(decision,2).split('### '+id+' ').length===2,'missing decision record')
  }
  for(const row of rules.values())check(req.has(row[1]) && decisions.has(row[2]),'invalid business rule')
  for(const [id,row] of deferred)check(req.has(id)&&row[2]==='DEFERRED','deferred scope changed')
  check([...req.keys()].filter(id=>id.startsWith('FUT-')).length===deferred.size,'deferred count')
  const approvedPhases=rows(plan).filter(r=>r[0].startsWith('[PH-'))
  check(approvedPhases.length===phases.size,'phase scope')
  const approvedModules=new Set(approvedPhases.flatMap(r=>r[1].match(/MOD-\d\d\.\d\d/g)||[]))
  check(modules.size===approvedModules.size && [...modules.keys()].every(id=>approvedModules.has(id)),'module scope')
  check(tasks.size===spec.size && tasks.size===t.filter(r=>r[0].startsWith('PH-')).length,'task scope')
  for(const [id,row] of tasks){
    const expected=spec.get(id)
    check(expected && row.slice(0,5).join('|')===expected.slice(0,5).join('|') && row[9]===expected[7],'task mapping')
    check(row[7]==='Yes' && active.includes(row[8]),'invalid status or scope')
    check(row[5].split(/\s+/).every(x=>req.has(x)&&!deferred.has(x)) && decisions.has(row[6]),'unresolved requirement or decision')
    check(phases.has(row[0]) && (row[0]==='PH-00'?row[1]==='—':modules.has(row[1])&&row[1].slice(4,6)===row[0].slice(3)),'task owner')
    check(!tests.has(row[9]),'duplicate test')
    tests.add(row[9])
    if(row[8]==='VERIFIED'){
      const e=evidenceById.get(row[9])
      check(e && e[1].length>=8 && /^PASS\b/.test(e[2]),'missing passing evidence')
      check(row[0]==='PH-00'||approvals.has(row[1]),'unapproved task')
      if(row[0]!=='PH-00')check(decisions.get(row[6])[2]==='ACCEPTED','unapproved decision')
      check(row[10]==='—','verified blocked task')
    }
  }
  for(const [id,row] of workflow){
    check(!tasks.has(id)&&active.includes(row[1])&&!gates.has(row[2])&&row[3]===(row[1]==='VERIFIED'?'PASSED':'NOT_PASSED'),'workflow gate')
    const acceptance={'TASK-047':[47,51],'TASK-048':[52,57],'TASK-049':[58,64],'TASK-050':[65,67],'TASK-051':[120,122]}[id]
    if(row[3]==='PASSED'){
      check(acceptance,'unknown workflow')
      for(let n=acceptance[0];n<=acceptance[1];n++)
        check(evidenceById.get('TEST-'+seq(n))?.includes('PASS'),'missing workflow evidence')
    }
    gates.add(row[2])
  }
  const report=generateProgress({tasks,phases,modules,progress,approvedPhases,gates,seq,check,section,active})
  validateReferences({progress,decision,handoff,plan,requirements,req,decisions,rules,phases,modules,tasks,workflow,tests,gates,sessionIds,evidenceById,rows,section,index,seq,check})
  return report
}
