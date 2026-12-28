import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, unlinkSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatch, initialize } from '../scripts/hooks/events.mjs'

const sha = v => createHash('sha256').update(v).digest('hex')
function turn(t) {
  const root = mkdtempSync(join(tmpdir(), 'jf-turn-'))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  const dir = join(root,'runtime')
  const authority = join(root,'authority')
  mkdirSync(join(dir,'task-state'),{recursive:true})
  mkdirSync(authority)
  const name = sha('session') + '.json'
  const file = join(dir,'task-state',name)
  const call = (hook_event_name, extra={}) => dispatch(hook_event_name, {
    hook_event_name, session_id:'session', turn_id:'one', permission_mode:'default',
    stop_hook_active:false, ...extra
  },dir,authority)
  const model = (extra={}) => call('PostModelRequest',{status:'completed',...extra})
  const use = (command, tool_name='Bash') => call('PreToolUse',{tool_name,tool_input:{command}})
  function bind(change={}, approve=true) {
    const state = {task:'TASK-050',mode:'implementation',scopeApproved:true,gate:'OPEN',
      sessionHash:sha('session'),turnHash:sha('one'),mandatoryEvidence:true,check:'PASS',
      trackingSynced:true,hookHealthy:true,risk:'small',sensitive:false,writer:'main',
      revision:sha('diff'),...change}
    writeFileSync(file,JSON.stringify(state))
    if (approve) writeFileSync(join(authority,name),JSON.stringify({sha256:sha(JSON.stringify(state))}))
  }
  return {call,model,use,bind,dir,file}
}

function blocked(out) {
  assert.ok(out.systemMessage)
  assert.equal(out.decision,undefined)
}

for (const [label,commands] of [
  ['conversation',[]],['explanation',['Get-Content docs/requirements.md']],
  ['PR title and description',['git log --oneline -5; git diff --stat','git status -sb']],
  ['ordinary planning',['git ls-files','rg TODO docs']]
]) test('quiet '+label,t=>{
  const {call,model,use,dir} = turn(t)
  model()
  for (const command of commands) assert.deepEqual(use(command),{})
  assert.deepEqual(call('Stop',{last_assistant_message:'private text'}),{})
  assert.deepEqual(readdirSync(dir,'utf8').sort(),['task-state','turn-activity'])
  for (const file of readdirSync(join(dir,'turn-activity'))) assert.match(file,/^[a-f0-9]{64}\.seen$/)
})

test('planning and packet readers never request continuation',t=>{
  const {call,model} = turn(t)
  assert.deepEqual(call('Stop',{permission_mode:'plan'}),{})
  const reader = {agent_type:'reviewer',agent_id:'child'}
  blocked(call('SubagentStop',reader))
  model(reader)
  assert.deepEqual(call('SubagentStop',reader),{})
  blocked(call('Stop'))
  blocked(call('SubagentStop',{...reader,agent_id:'other'}))
  blocked(call('SubagentStop',{agent_type:'unknown',agent_id:'child'}))
})

test('a reader with a denied edit must report missing approval',t=>{
  const {call,model} = turn(t)
  const reader = {agent_type:'reviewer',agent_id:'child'}
  model(reader)
  const denied = call('PreToolUse',{...reader,tool_name:'Edit',tool_input:{command:'*** Update File: docs/example.md'}})
  assert.equal(denied.hookSpecificOutput.permissionDecision,'deny')
  model(reader)
  blocked(call('SubagentStop',reader))
})

for (const [command,tool] of [
  ['*** Update File: docs/example.md','apply_patch'], ['npm test'], ['node scripts/check.mjs'],
  ['git status && npm run verify'], ['git log --output=file'], ['git diff > out'],
  ['git log -1 --out"put"=report.txt'], ['git log --outp=report.txt'], ['git show HEAD:outside.txt']
]) test('unbound implementation stays blocked after '+command,t=>{
  const {call,use,model} = turn(t)
  model()
  assert.deepEqual(use(command,tool),{})
  model()
  blocked(call('Stop',{last_assistant_message:'Just a question'}))
})

test('a sensitive Git revision is denied before execution and still warns',t=>{
  const {call,use,model} = turn(t)
  model()
  assert.equal(use('git show HEAD:.env').hookSpecificOutput.permissionDecision,'deny')
  blocked(call('Stop'))
})

test('sensitive, out-of-scope and denied reads are not quiet', t=>{
  for (const command of ['cat .env','cat ../profile','Get-Content docs/private.key','git show HEAD:secrets']) {
    const {call,model,use}=turn(t)
    model()
    use(command)
    blocked(call('Stop'))
  }
})

test('configured Git helpers require verification without executing them', t=>{
  const keys = ['GIT_CONFIG_COUNT','GIT_CONFIG_KEY_0','GIT_CONFIG_VALUE_0']
  const prior = keys.map(k=>process.env[k])
  try {
    for (const key of ['core.fsmonitor','diff.external']) {
      process.env.GIT_CONFIG_COUNT='1'
      process.env.GIT_CONFIG_KEY_0=key
      process.env.GIT_CONFIG_VALUE_0='synthetic-helper-never-run'
      const {call,model,use}=turn(t)
      model()
      use('git status')
      blocked(call('Stop'))
    }
  } finally {
    keys.forEach((k,i)=>{ if(prior[i]===undefined) delete process.env[k]; else process.env[k]=prior[i] })
  }
})

test('turn and session isolation and missing events fail closed',t=>{
  const {call,use,model} = turn(t)
  blocked(call('Stop'))
  model({status:'failed'})
  blocked(call('Stop'))
  model()
  blocked(call('Stop',{session_id:'other'}))
  blocked(call('Stop',{turn_id:'two'}))
  blocked(call('Stop',{stop_hook_active:true}))
  use('npm test')
  blocked(call('Stop'))
  model({turn_id:'two'})
  assert.deepEqual(call('Stop',{turn_id:'two'}),{})
})

test('failed mandatory tests, missing approval, stale state and lost binding warn',t=>{
  const {call,bind,model,file} = turn(t)
  model()
  bind({},false)
  assert.throws(()=>call('Stop'),/ENOENT/)
  for (const change of [{check:'FAIL'},{scopeApproved:false},{gate:'CLOSED'},{mandatoryEvidence:false},
    {check:'NOT_RUN'},{risk:'medium'},{turnHash:sha('old')}]) {
    bind(change)
    blocked(call('Stop'))
  }
  bind()
  model()
  assert.deepEqual(call('Stop'),{})
  unlinkSync(file)
  blocked(call('Stop'))
})

test('only a bound authorized repair may consume a round',t=>{
  const {bind,call,dir,model} = turn(t)
  initialize(dir,'TASK-050')
  bind({check:'FAIL',reason:'LOCAL_ASSERTION',budgetAvailable:true,repairAuthorized:true,failureId:'test'})
  model()
  assert.equal(call('Stop').decision,'block')
  blocked(call('Stop'))
})
