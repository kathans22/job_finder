export function validateReferences({progress,decision,handoff,plan,requirements,req,decisions,rules,phases,modules,tasks,workflow,tests,gates,sessionIds,evidenceById,rows,section,index,seq,check}){
  const revisions=new Set([...section(progress,8).matchAll(/^(REV-\d{3}) •/gm)].map(m=>m[1]))
  const known=new Set([...req.keys(),...decisions.keys(),...rules.keys(),...phases.keys(),...modules.keys(),...tasks.keys(),...workflow.keys(),...tests,...gates,...revisions,...sessionIds])
  for(const id of evidenceById.keys()){
    const n=Number(id.slice(5))
    if((n>=47&&n<=67)||(n>=120&&n<=122))known.add(id)
  }
  const provider=index(rows(section(progress,5)),/^SP-\d{3}$/,5)
  check(provider.size===12,'provider scope')
  for(const row of provider.values()){
    check(req.has(row[0]),'unknown provider requirement')
    for(const id of row[3].match(/TEST-\d{3}/g)||[]) {
      check(+id.slice(5)>=68 && +id.slice(5)<=119,'unknown provider case')
      known.add(id)
    }
  }
  for(let n=68;n<=119;n++)check(known.has('TEST-'+seq(n)),'provider acceptance missing')
  for(const doc of [progress,decision,handoff,plan,requirements]){
    for(const id of doc.match(/\b(?:PH-\d+|MOD-\d+\.\d+|(?:TASK|TEST|GATE|DEC|REV|REQ|BR|SESSION|FUT|SP|GOV|GIT|DEPLOY|PERF|SEC|LLM|KEY|SOURCE|SEARCH|QUERY|EXPORT|EMAIL|SCHED|OPS|PIPE|PRIV)-\d+)\b/g)||[])check(known.has(id),'dangling reference '+id)
  }
}
