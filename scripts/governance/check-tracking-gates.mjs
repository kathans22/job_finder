import { readFileSync, lstatSync, readdirSync } from 'node:fs'
import { resolve, relative, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validate } from './validate-tracking.mjs'

export function readRegisters(root=process.cwd()){
  const canonical=['progress','decision','session_handoff']
  const ignored=new Set(['.git','node_modules','.agent-runtime','MASTER_DEVELOPMENT','graphify-out'])
  function walk(path) {
    for(const entry of readdirSync(path,{withFileTypes:true})){
      const file=resolve(path,entry.name)
      if(entry.isDirectory()&&!ignored.has(entry.name))walk(file)
      if(!/^(progress|decisions?|session[_-]handoff)\.md$/i.test(basename(file)))continue
      const key=relative(root,file).replaceAll('\\','/')
      if(!canonical.some(n=>key==='docs/tracking/'+n+'.md'))throw Error('competing tracking path')
    }
  }
  walk(root)
  const files={}
  for(const name of [...canonical,'requirements','development_plan']){
    const dir=resolve(root,'docs',canonical.includes(name)?'tracking':'')
    const file=resolve(dir,name+'.md')
    const stat=lstatSync(file)
    if(!lstatSync(resolve(root,'docs')).isDirectory()||!lstatSync(dir).isDirectory()||!stat.isFile()||stat.size>2_000_000)
      throw Error('invalid canonical file')
    files[name]=readFileSync(file,'utf8')
  }
  return files
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=validate(readRegisters())
  console.log('Verified mandatory tasks',report.tasks,report.percent,'modules',report.modules,'phases',report.phases)
  if(process.argv.includes('--functions'))console.table(report.functions)
}
