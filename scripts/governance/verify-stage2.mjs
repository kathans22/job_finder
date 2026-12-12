import { execFileSync, spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { checkGit } from './check-git-policy.mjs'
import { checkTree } from './check-ownership.mjs'
import { checkFrozen, regular, sha, checkBytes } from './check-frozen-contract.mjs'
import { assess } from './check-phase-gates.mjs'

const revision = 'be40eb2b4ee1b7ee1a933239b7fd1c325464d8e7'
const trusted = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))

function repo(dir) {
  return (...args) => {
    try {
      return execFileSync('git', ['--no-replace-objects', ...args], {
        cwd: dir, timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024
      })
    } catch {
      throw Error('Required Git read failed: ' + args[0])
    }
  }
}

const approved = '28eac6a55e9292657ef49202e2923e52413c4a99'
const paths = [
  ".codex/agents/explorer.toml",
  ".codex/agents/reviewer.toml",
  ".codex/agents/security_reviewer.toml",
  ".codex/config.toml",
  ".codex/hooks.json",
  "docs/agentic/stage2-first.json",
  "docs/agentic/stage2-results.json",
  "docs/agentic/stage2.md",
  "docs/tracking/decision.md",
  "docs/tracking/progress.md",
  "docs/tracking/session_handoff.md",
  "evals/fixtures/stage2.json",
  "scripts/evaluation/compare-baseline.mjs",
  "scripts/evaluation/run-evals.mjs",
  "scripts/governance/verify-stage2.mjs",
  "scripts/hooks/events.mjs",
  "scripts/hooks/model-usage.mjs",
  "scripts/hooks/pre-tool-use.mjs",
  "scripts/hooks/stop.mjs",
  "scripts/hooks/subagent-stop.mjs",
  "tests/stage2/expected.json",
  "tests/stage2/stage2.test.mjs"
]
const root = trusted
const git = repo(root)
const read = name => regular(root, name).toString().replaceAll('\r\n', '\n')
const old = name => git('show', approved + ':' + name).toString()

function verify() {
  const policy = JSON.parse(git('show', revision + ':evals/manifest.json'))
  const head = git('rev-parse', 'HEAD').toString().trim()
  if (head === approved) checkGit(git, revision, policy)
  else {
    const first = git('rev-list', '--reverse', approved + '..HEAD').toString().trim().split('\n')[0]
    checkGit(git, first, { ...policy, base: approved, taskId: 'TASK-048', branch: 'feature/agentic-stage-2' })
  }
  git('merge-base', '--is-ancestor', approved, 'HEAD')
  checkFrozen(root, git, revision, policy)
  const ignored = git('ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--',
    '.codex/', 'tests/stage2/', 'evals/', 'scripts/evaluation/', 'scripts/hooks/', 'docs/agentic/')
  assert.equal(ignored.length, 0, 'Unexpected ignored files in governed directories')
  const originals = checkTree(root, git, approved, { ...policy, allowedPaths: paths,
    protectedPaths: policy.protectedPaths.filter(p => !['.codex/', 'evals/'].includes(p)) })
  for (const name of paths) {
    const body = read(name)
    assert.ok(body.trim() && !/^(?:<<<<<<< |>>>>>>> )|[ \t]+$/m.test(body), 'Check ' + name)
  }
  const docs = ['development_plan', 'tracking/progress', 'tracking/decision',
    'tracking/session_handoff'].map(name => 'docs/' + name + '.md')
  // Historical validation and a separate successor contract. No substituted current inputs.
  assess(...docs.map(old))
  const [, progress, decisions, handoff] = docs.map(read)
  for (const [doc, n] of [[progress, 10], [decisions, 5], [handoff, 11]]) {
    const headings = Array.from(doc.matchAll(/^## (\d+)\. /gm), m => +m[1])
    assert.ok(headings.length === n && headings.every((x, i) => x === i + 1))
  }
  const product = text => text.split('## 2. Status')[1].split('### REV-002')[0].split('## 7.')[0].trim()
  assert.equal(sha(product(progress)), sha(product(old(docs[1]))), 'Product or Stage 1 evidence changed')
  assert.match(decisions, /^\| DEC-020 \| Independent exploration and review \| ACCEPTED \|/m)
  assert.match(progress, /^\| TASK-048 \| (?:IMPLEMENTED|BLOCKED) \| GATE-020 \| NOT_PASSED \|$/m)
  // Owner approval and technical readiness are independent. Pin this blocked checkpoint.
  assert.match(decisions, /^\| DEC-021 \| Controlled parallel writers and learning \| ACCEPTED \|/m)
  assert.match(progress, /^\| TASK-049 \| BLOCKED \| GATE-021 \| NOT_PASSED \|$/m)
  const resume = handoff.split('\n').filter(line => line.startsWith('Resume '))
  const session = progress.match(/SESSION-\d{3,}/)?.[0]
  const log = progress.split('## 10. Progress changelog')[1] ?? ''
  const entries = [...log.matchAll(/^\d{4}-\d\d-\d\dT\S+ • (SESSION-\d{3,})\b/gm)]
  assert.ok(session && Number(session.slice(8)) >= 7 && entries.at(-1)?.[1] === session, 'Stale progress')
  assert.equal(handoff.match(/SESSION-\d+/)?.[0], session)
  assert.deepEqual(resume, ['Resume ' + session + ' TASK-048 next=TASK-049 approval=GRANTED gate=GATE-020 stage3=BLOCKED'])
  for (let test = 58; test <= 64; test++) {
    const rows = progress.split('\n').filter(line => line.startsWith('| TEST-0' + test + ' |'))
    assert.ok(rows.length === 1 && rows[0].endsWith('| NOT_RUN |'), 'Premature Stage 3 result')
  }
  for (let test = 52; test <= 57; test++) {
    const rows = progress.split('\n').filter(line => line.startsWith('| TEST-0' + test + ' |'))
    assert.ok(rows.length === 1 && rows[0].includes('| PASS | '), 'Missing local evidence for ' + test)
  }
  for (const [path, hash] of [
    ['stage2-first', '31142829cea577ca821647c5bfec36a0d03bab0bfeee2c1467a09abe09b5ca65'],
    ['stage2-results', 'bd2d50b8f92f18fbc4612a1ec15fbcdcf1fc0073567db89cd4be87927ecd1ebc']
  ]) checkBytes(read('docs/agentic/' + path + '.json'), hash)
  console.log('Stage 1 frozen inputs:', policy.frozen.length, 'Local originals:', originals)
  for (const args of [['--test', 'tests/stage2/stage2.test.mjs'],
    ['scripts/evaluation/compare-baseline.mjs', 'docs/agentic/stage2-results.json']]) {
    const run = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', timeout: 60000 })
    if (run.status !== 0) throw Error('Local check failed or interrupted')
  }
  console.log('Local checks passed. No activation, promotion, Git or application approval.')
}

try { verify() } catch (error) {
  console.error('Stage 2 blocked:', error.message.split('\n')[0])
  process.exitCode = 1
}
