import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, lstatSync, existsSync, readFileSync, writeFileSync,
  renameSync, rmdirSync } from 'node:fs'
import { join, isAbsolute, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const base = join(root, '.agent-runtime')
const digest = value => createHash('sha256').update(value).digest('hex')
const match = (s, re) => typeof s === 'string' && re.test(s)
const id = s => match(s, /^[a-zA-Z0-9._:-]{1,160}$/)
const roleNames = ['explorer', 'reviewer', 'security_reviewer']
const deny = reason => ({ hookSpecificOutput: {
  hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason
} })
const blocked = { systemMessage: 'Verification incomplete. Stop and report the blocker. No continuation authorized. See docs/agentic/stage2.md.' }

function directory(path) {
  if (!existsSync(path)) {
    try { mkdirSync(path) } catch (e) { if (e.code !== 'EEXIST') throw e }
  }
  if (!lstatSync(path).isDirectory()) throw Error('Unsafe runtime directory')
  return path
}

function read(file) {
  const st = lstatSync(file)
  if (!st.isFile() || st.size > 32768 || st.nlink !== 1) throw Error('Unsafe runtime input')
  return JSON.parse(readFileSync(file, 'utf8'))
}

export function preTool(event) {
  const { tool_name: tool, tool_input: input } = event
  if (event.agent_id || event.agent_type) return deny('This specialist must use only its read-only packet.')
  const cmd = input?.command
  if (typeof cmd !== 'string') return deny('Missing command for matched tool.')
  if (tool === 'apply_patch' || tool === 'Edit' || tool === 'Write') {
    const paths = [...cmd.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)]
    if (!paths.length || paths.some(([, p]) => protectedFile(p))) return deny('Protected or ambiguous patch path.')
    return {}
  }
  if (tool !== 'Bash') return deny('Unexpected tool alias. Check the trusted hook configuration.')
  const s = cmd.replaceAll(/\r?\n/g, " ").replace(/["'\x60]/g, '').replaceAll('\\', '/')
  if (/\buser\.(email|name)\b|GIT_(AUTHOR|COMMITTER)_(EMAIL|NAME)|--(?:reset-)?author\b/i.test(s) &&
      !/^git config (?:--(?:local|global) )?--get user\.(name|email)\s*$/i.test(s)) return deny('Git identity is immutable.')
  if (/\bgit(?:\.exe)?\b.*\b(?:reset|clean|rebase|stash|merge|restore|checkout|switch|revert|update-ref|filter-branch|cherry-pick|rm)\b|\bpush\b.*(?:--force| -f\b| \+)|--no-verify|--amend|\b(?:migrate|deploy|terraform apply|kubectl apply)\b/i.test(s)) {
    return deny('History, deployment or migration requires separate review.')
  }
  if (/\bgit(?:\.exe)?\b.*\b(?:branch|tag)\b.*\s(?:-[dfm]|--(?:delete|force|move))|\bgit(?:\.exe)?\b.*\bworktree\s+(?:remove|move|prune|add)|\bpush\b.*(?:--delete| -d\b| :)/i.test(s)) {
    return deny('Destructive branch, tag or worktree operation.')
  }
  if (/\b(?:node|python[\d.]*|py|ruby|perl|bash|sh|pwsh|powershell|cmd)(?:\.exe)?\s+.*(?:-[ecp]\b|--eval|--print|-command|-enc|\/c\b)|\b(?:iex|invoke-expression|eval)\b/i.test(s)) {
    return deny('Inline interpreter commands require independent review.')
  }
  if (/<<|@["\x27]\s*\r?\n/i.test(cmd) || /(?:\b(?:cat|type|gc|get-content|echo|write-output|printenv|set)\b).*(?:\.env\b|credential|token|secret|api.key|private.key)|\b(?:printenv|env)\s*$|\bgit credential (?:fill|approve)/i.test(s)) {
    return deny('Secret output or shell source editing denied.')
  }
  if (/(?:>|writefile|appendfile|write_text|write_bytes|copyfile|open\s*\(|set-content|out-file|add-content|remove-item|\brm\b|\bmv\b|\bcp\b|\btee\b|\bsed\s+-i)/i.test(s) &&
      /tests\/(?:acceptance|contract|stage2|governance|e2e)|shared\/|backend\/migrations|\.github\/|\.agents\/|agents\.md|evals\/|\.codex\/|scripts\/(?:hooks|governance|evaluation)|master_development|\.agent-runtime/i.test(s)) {
    return deny('Protected destination.')
  }
  return {}
}

function protectedFile(raw) {
  const path = raw.trim().replaceAll('\\', '/')
  return /[:\x00-\x1f]|^(?:\/|\.)|(?:^|\/)\.{1,2}(?:\/|$)|[. ](?:\/|$)/.test(path) ||
    /^(?:master_development(?:\/|_prompt\.md)|google-job-search-guide\.md|analyze two documents\.pdf|AGENTS\.md|shared\/|backend\/migrations\/|tests\/(?:acceptance|contract|governance|stage2|e2e)\/|evals\/|scripts\/(?:governance|evaluation|hooks)\/)/i.test(path)
}

// Provision once at authorized task start. Never reinitialize a missing ledger mid-task.
export function initialize(home, task) {
  if (!match(task, /^TASK-\d{3,6}$/)) throw Error('Invalid task')
  const dir = directory(join(directory(home), 'retry-counters'))
  writeFileSync(join(dir, task + '.json'), JSON.stringify({ rounds: [], stopped: false }),
    { flag: 'wx', flush: true })
}

// One lock and durable counter per logical task, independent of agent and chat.
export function reserve(home, task, agent, fingerprint) {
  if (!match(task, /^TASK-\d{3,6}$/) || !id(agent) || !id(fingerprint)) return false
  const dir = directory(join(directory(home), 'retry-counters'))
  const lock = join(dir, task + '.lock')
  const file = join(dir, task + '.json')
  try { mkdirSync(lock) } catch { return false }
  try {
    if (!existsSync(file)) return false
    const prior = read(file)
    if (prior.stopped !== false || !Array.isArray(prior.rounds) || prior.rounds.length >= 3) return false
    if (prior.rounds.some(r => !match(r.agent, /^[0-9a-f]{64}$/) || !match(r.failure, /^[0-9a-f]{64}$/))) return false
    const key = digest(fingerprint)
    if (prior.rounds.some(r => r.failure === key)) prior.stopped = true
    else prior.rounds.push({ failure: key, agent: digest(agent) })
    const tmp = join(dir, randomUUID() + '.tmp')
    writeFileSync(tmp, JSON.stringify(prior), { flag: 'wx', flush: true })
    renameSync(tmp, file)
    return !prior.stopped
  } finally { rmdirSync(lock) }
}

export function usage(event, home, task) {
  const counts = {}
  for (const name of ['input_tokens', 'cached_input_tokens', 'output_tokens', 'reasoning_output_tokens', 'total_tokens']) {
    const value = event.token_usage?.[name]
    if (Number.isSafeInteger(value) && value >= 0) counts[name] = value
  }
  if (Object.keys(counts).length === 0) return
  const dir = directory(join(directory(home), 'metrics'))
  const row = { task, model: digest(String(event.model ?? 'unknown')),
    agent: digest(String(event.agent_id ?? event.session_id)), counts }
  writeFileSync(join(dir, randomUUID() + '.json'), JSON.stringify(row), { flag: 'wx' })
}

export function reviewGate(state) {
  if (state.scopeApproved !== true || !id(state.writer) || !match(state.revision, /^[a-f0-9]{64}$/) ||
      !['small', 'medium', 'risky'].includes(state.risk) || typeof state.sensitive !== 'boolean') return false
  const required = state.risk === 'small' && !state.sensitive ? [] : ['reviewer']
  if (state.sensitive) required.push('security_reviewer')
  const used = new Set([state.writer])
  return required.every(role => {
    if (!Array.isArray(state.reviews)) return false
    const reviews = state.reviews.filter(r => r?.role === role)
    const r = reviews[0]
    if (reviews.length !== 1 || !id(r.agent) || used.has(r.agent) ||
        r.revision !== state.revision || r.result !== 'PASS' || r.openFindings !== 0 ||
        !match(r.evidence, /^[a-f0-9]{64}$/)) return false
    used.add(r.agent)
    return true
  })
}

export function stop(event, state, home) {
  if (event.permission_mode === 'plan' || state?.mode === 'plan') return {}
  if (!state) return blocked
  if (event.hook_event_name === 'SubagentStop') {
    if (!roleNames.includes(event.agent_type) || !id(event.agent_id)) return blocked
    // Reviewers may return findings. They never continue as writers or approve themselves.
    return {}
  }
  if (event.agent_id || event.agent_type || state.mode !== 'implementation' || state.scopeApproved !== true ||
      state.gate !== 'OPEN' || state.trackingSynced !== true || state.hookHealthy !== true ||
      !id(event.session_id) || digest(event.session_id) !== state.sessionHash ||
      !id(event.turn_id) || digest(event.turn_id) !== state.turnHash ||
      !['default', 'acceptEdits'].includes(event.permission_mode)) return blocked
  if (!match(state.task, /^TASK-\d{3,6}$/) || state.mandatoryEvidence !== true) return blocked
  if (state.check === 'PASS') return reviewGate(state) ? {} : blocked
  if (event.stop_hook_active !== false || state.check !== 'FAIL' ||
      state.reason !== 'LOCAL_ASSERTION' || state.repairAuthorized !== true ||
      !id(event.session_id) || !id(state.failureId) || state.budgetAvailable !== true) return blocked
  if (!reserve(home, state.task, event.agent_id ?? event.session_id, state.failureId)) return blocked
  return { decision: 'block', reason: 'Recheck the approved local assertion in ' + state.task +
    '. Repair only within the signed-off scope. Stop on any approval or evidence gap.' }
}

// Read an approval digest from an operator-managed location outside the workspace.
// Its OS permissions must prevent the writer from editing it. No fallback to local assertions.
function trusted(state, directoryPath, session) {
  if (!directoryPath || !isAbsolute(directoryPath)) return false
  const rel = relative(root, directoryPath)
  if (!(rel === '..' || rel.startsWith('../') || rel.startsWith('..\\') || isAbsolute(rel))) return false
  if (!lstatSync(directoryPath).isDirectory()) return false
  const approval = read(join(directoryPath, digest(session) + '.json'))
  return approval.sha256 === digest(JSON.stringify(state))
}

// Do not treat a configured external diff or filesystem monitor as passive.
function passiveGit() {
  if (process.env.GIT_EXTERNAL_DIFF) return false
  const probe = spawnSync('git', ['--no-pager', 'config', '--name-only', '--get-regexp',
    '^(core\\.fsmonitor|diff\\.external|diff\\..*\\.command)$'],
  { stdio: 'ignore', timeout: 1000, windowsHide: true })
  return !probe.error && probe.status === 1
}

// A quiet turn is evidence of read-only activity, never approval or a passed check.
// Classify observed operations, never assistant text, user wording or transcripts.
function inspection(event) {
  const cmd = event.tool_input?.command
  if (event.tool_name !== 'Bash' || typeof cmd !== 'string') return false
  let safeGit
  return cmd.split(/\s*(?:;|&&|\r?\n)\s*/).filter(Boolean).every(part => {
    const s = part.trim()
    if (/[|&<>$\x60(){}]|--(?:output|ext-diff|textconv|exec-path|open-files-in-pager)\b/i.test(s)) return false
    if (/(?:^|[\s/\\])(?:\.env(?:\.|$)|\.ssh|\.aws|\.git[/\\]|\.codex[/\\]|\.agent-runtime)|(?:password|credential|token|secret|private.key|\.pem\b|\.key\b)/i.test(s)) return false
    // Only known inspection flags and revisions. Shell quoting, revision paths,
    // abbreviated write options and unknown arguments require verification.
    if (/^git(?:\.exe)?\s+(?:status|log|diff|show|rev-parse|ls-files|ls-tree|shortlog|describe|grep|blame)(?:\s|$)/i.test(s)) {
      const args = s.split(/\s+/).slice(2)
      if (!args.every(arg => /^(?:--(?:short|branch|porcelain|oneline|stat|shortstat|numstat|name-only|name-status|cached|staged|check|no-patch|no-color|no-ext-diff|no-textconv|show-toplevel|abbrev-ref|max-count=\d+)|-(?:sb|s|b|n|\d+)|HEAD(?:[~^]\d*)?|[0-9a-f]{1,40}|--|README\.md|AGENTS\.md|docs)$/.test(arg))) return false
      return safeGit ??= passiveGit()
    }
    if (/^(?:pwd|Get-Location)$/i.test(s)) return true
    if (/[:]|(?:^|[\\/])\.\.(?:[\\/]|$)|--(?:pre|hostname-bin|search-zip)\b/i.test(s)) return false
    return /^(?:cat|head|tail|Get-Content)(?:\s+-(?:Raw|Encoding\s+utf8))*\s+(?:AGENTS\.md|README\.md|(?:docs|MASTER_DEVELOPMENT)[\\/][\w./\\-]+\.md)$/i.test(s) ||
      /^(?:ls|dir|Get-ChildItem)(?:\s+(?:docs|MASTER_DEVELOPMENT))?$/i.test(s) ||
      /^rg\s+[\w-]+\s+(?:docs|MASTER_DEVELOPMENT)$/i.test(s)
  })
}

function turnFile(home, event, kind) {
  const turn = digest(JSON.stringify([event.session_id, event.turn_id]))
  return join(home, 'turn-activity', turn + '.' + kind)
}

function mark(home, event, kind) {
  if (!id(event.turn_id)) return
  directory(join(directory(home), 'turn-activity'))
  const path = turnFile(home, event, kind)
  try {
    writeFileSync(path, '', { flag: 'wx' })
  } catch (e) {
    if (e.code !== 'EEXIST' || !lstatSync(path).isFile()) throw e
  }
}

function quietTurn(home, event) {
  if (!id(event.turn_id) || event.stop_hook_active !== false ||
      !existsSync(join(home, 'turn-activity'))) return false
  directory(join(home, 'turn-activity'))
  const seen = turnFile(home, event, event.agent_id ? digest(event.agent_id) : 'seen')
  const work = turnFile(home, event, 'work')
  if (!existsSync(seen) || !lstatSync(seen).isFile() || existsSync(work)) return false
  return true
}

export function dispatch(name, event, home = base, approvals = process.env.JF_OPERATOR_APPROVALS) {
  if (event?.hook_event_name !== name || !id(event.session_id)) throw Error('Invalid hook envelope')
  if (name === 'PreToolUse') {
    const result = preTool(event)
    if (result.hookSpecificOutput || !inspection(event)) mark(home, event, 'work')
    return result
  }
  const stateFile = join(home, 'task-state', digest(event.session_id) + '.json')
  let state
  if (existsSync(home)) {
    directory(home)
    if (existsSync(join(home, 'task-state'))) directory(join(home, 'task-state'))
    if (existsSync(stateFile)) state = read(stateFile)
  }
  const reader = roleNames.includes(event.agent_type) && id(event.agent_id)
  if (name === 'PostModelRequest' && (reader || (!event.agent_id && !event.agent_type))) {
    if (existsSync(stateFile)) mark(home, event, 'work')
    else if (event.status === 'completed') mark(home, event, reader ? digest(event.agent_id) : 'seen')
  }
  // An invalid receipt or missing task file must never turn active work into chat.
  if (!state && !existsSync(stateFile)) {
    if (name === 'SubagentStop' && reader && quietTurn(home, event)) return {}
    if (name === 'Stop' && !event.agent_id && !event.agent_type && quietTurn(home, event)) return {}
  }
  if (state && !match(state.task, /^TASK-\d{3,6}$/)) throw Error('Invalid binding')
  if (state && !trusted(state, approvals, event.session_id)) state = undefined
  if (name === 'PostModelRequest') {
    usage(event, home, state?.task ?? 'unassigned')
    return {}
  }
  return stop(event, state, home)
}

export async function run(name) {
  try {
    let input = ''
    process.stdin.setEncoding('utf8')
    for await (const chunk of process.stdin) {
      input += chunk
      if (input.length > 1048576) throw Error('Oversize')
    }
    process.stdout.write(JSON.stringify(dispatch(name, JSON.parse(input))))
  } catch {
    if (name === 'PreToolUse') process.stdout.write(JSON.stringify(deny('Invalid policy input.')))
    else if (name === 'PostModelRequest') process.stdout.write('{}')
    else process.stdout.write(JSON.stringify(blocked))
    process.stderr.write('Hook input or state unavailable. Recheck governance independently.\n')
  }
}
