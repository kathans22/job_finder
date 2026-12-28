export function generateProgress({tasks,phases,modules,progress,approvedPhases,gates,seq,check,section,active}){
  const pct=(n,d)=>Number((100*n/d).toFixed(2))+'%'
  function totals(list){
    const verified=list.filter(r=>r[8]==='VERIFIED').length
    return [verified+'/'+list.length,pct(verified,list.length),verified===list.length]
  }
  function rollup(row,list,start){
    check(list.length,'empty scope')
    const [fraction,percent,complete]=totals(list)
    check(row[start]===fraction && /^\d+(\.\d{1,2})?%$/.test(row[start+1]) && parseFloat(row[start+1])===parseFloat(percent),'wrong progress')
    return complete
  }
  const all=[...tasks.values()]
  let prior=true,finished=0,passed=0
  for(const [id,r] of modules){
    const complete=rollup(r,all.filter(t=>t[1]===id),1)
    check(r[3]===(complete?'PASSED':'NOT_PASSED'),'module gate')
    if(complete)finished++
  }
  for(const [id,r] of phases){
    const list=all.filter(t=>t[0]===id)
    const complete=rollup(r,list,2)
    const i=Number(id.slice(3))
    check(approvedPhases[i]?.[0].startsWith('['+id+']')&&approvedPhases[i][2]===r[4]&&!gates.has(r[4]),'phase mapping')
    gates.add(r[4])
    check(active.includes(r[1]) && (r[1]==='VERIFIED')===complete && r[5]===(complete?'PASSED':'NOT_PASSED'),'phase gate')
    if(i)check(r[7]==='GATE-'+seq(i),'gate dependency')
    if(list.some(t=>t[8]!=='NOT_STARTED'))check(prior && !/^Not approved/i.test(r[6]),'unauthorized phase')
    if(complete)passed++
    prior=prior&&complete
  }
  const [fraction,percent]=totals(all)
  check(progress.includes('Overall '+fraction+' ('+percent+'). Technical phases '+passed+'/'+phases.size+'. Implementation modules '+finished+'/'+modules.size+'.'),'wrong overall totals')
  check(section(progress,8).match(/^REV-\d{3} •/gm)?.length===new Set(section(progress,8).match(/^REV-\d{3} •/gm)).size,'duplicate revision')
  return {tasks:fraction,percent,modules:finished,phases:passed,functions:all.map(r=>[r[3],r[2],r[8]==='VERIFIED'?1:0])}
}
