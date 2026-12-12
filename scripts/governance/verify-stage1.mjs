import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { checkGit, checkAction } from './check-git-policy.mjs'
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

function verify() {
  const [mode, ...args] = process.argv.slice(2)
  if (mode === '--inspect-action') {
    checkAction(args)
    console.log('Read-only argument check passed. No command executed.')
    return
  }
  if (mode && (mode !== '--candidate' || args.length !== 1)) throw Error('Expected --candidate <checkout>')
  const root = mode ? realpathSync(args[0]) : trusted
  const git = repo(root)
  if (realpathSync(git('rev-parse', '--show-toplevel').toString().trim()) !== root) throw Error('Wrong root')
  for (const legacy of ['progress.md', 'session_handoff.md', 'docs/decisions.md']) {
    if (existsSync(join(root, legacy))) throw Error('Competing tracker')
  }
  const policy = JSON.parse(repo(trusted)('show', revision + ':evals/manifest.json').toString())
  checkGit(git, revision, policy)
  checkFrozen(root, git, revision, policy)
  const count = checkTree(root, git, revision, policy)
  const docs = ['development_plan', 'tracking/progress', 'tracking/decision', 'tracking/session_handoff']
  const result = assess(...docs.map(name => regular(root, 'docs/' + name + '.md').toString()))
  console.log('REV-001, frozen files:', policy.frozen.length, 'local originals:', count)
  console.log(JSON.stringify(result))
  if (mode) {
    // A candidate may not supply its own checker or regression suite.
    for (const file of policy.allowedPaths.filter(name => name.endsWith('.mjs'))) {
      const expected = sha(repo(trusted)('show', 'HEAD:' + file))
      checkBytes(git('show', 'HEAD:' + file), expected)
      checkBytes(git('show', ':' + file), expected)
      checkBytes(regular(root, file).toString().replaceAll('\r\n', '\n'), expected)
    }
    console.log('Candidate data audit passed. No candidate code executed.')
    return
  }
  const suite = spawnSync(process.execPath, ['--test', '--test-reporter=spec',
    join(root, 'tests/acceptance/stage1.test.mjs'), join(root, 'tests/governance/stage1.test.mjs')],
  { cwd: root, stdio: 'inherit', timeout: 90000 })
  if (suite.status !== 0) throw Error('Required checks failed or interrupted')
}

try {
  verify()
} catch (error) {
  console.error('Stage 1 blocked:', error.message)
  process.exitCode = 1
}
