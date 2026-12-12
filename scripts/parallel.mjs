// Run only from the coordinator's reviewed checkout. No Git writes.
import { execFileSync } from 'node:child_process'
import { realpathSync, lstatSync } from 'node:fs'
import { resolve, relative, isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { regular, sha } from './governance/check-frozen-contract.mjs'

export const builders = Object.freeze({
  backend_builder: 'Implement only the assigned server files. Report contract drift and missing tests. Never edit shared files, stage, commit, spawn, call providers or change infrastructure.',
  frontend_builder: 'Implement only the assigned UI files against the frozen schema. Report drift and missing tests. Never edit shared files, stage, commit, spawn or use live credentials.'
})

export function git(root, ...args) {
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/i.test(k)) delete env[k]
  return execFileSync('git', ['--no-replace-objects', ...args], {
    env, cwd: root, stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000, maxBuffer: 8 * 1024 * 1024
  })
}

function pathKey(p) {
  assert.ok(typeof p === 'string' && p.split('/').every(s =>
    /^[a-zA-Z0-9_][\w.-]*$/.test(s) && !s.endsWith('.') &&
    !/^(?:aux|con|prn|nul|com\d|lpt\d)(?:\.|$)/i.test(s)), 'Ambiguous path')
  return p.toLowerCase()
}

function hashTracked(root, base, file) {
  const blob = git(root, 'show', base + ':' + file)
  const raw = regular(root, file)
  const digest = sha(blob)
  assert.ok(sha(raw) === digest ||
    (!blob.includes(0) && sha(Buffer.from(raw.toString('latin1').replaceAll('\r\n','\n'), 'latin1')) === digest),
  'Contract bytes drifted')
  return digest
}

// The caller supplies an independent packet digest and resolves human approval outside both lanes.
export function freeze(packet, expectedDigest) {
  assert.equal(sha(JSON.stringify(packet)), expectedDigest, 'Packet drift')
  const { base, contract, lanes, task, moduleId } = packet
  assert.match(base, /^[a-f0-9]{40}$/)
  assert.match(task, /^TASK-\d{3,}$/)
  assert.match(moduleId, /^(MOD-\d\d\.\d\d|REV-003)$/)
  assert.deepEqual(Object.keys(lanes).sort(), Object.keys(builders))
  assert.ok(Object.keys(contract).length)
  const used = new Set()
  const unique = value => {
    assert.ok(!used.has(value), 'Overlapping assignment')
    used.add(value)
  }
  for (const [path, digest] of Object.entries(contract)) {
    unique(pathKey(path))
    assert.match(digest, /^[a-f0-9]{64}$/)
  }
  const roots = []
  for (const [role, lane] of Object.entries(lanes)) {
    const side = role.split('_')[0]
    assert.ok(lane.paths.length)
    for (const name of lane.paths) {
      unique(pathKey(name))
      assert.ok(name.startsWith(side + '/src/') || name.startsWith(side + '/tests/'), 'Outside builder area')
    }
    assert.match(lane.branch, /^feature\/[a-z0-9_-]+$/)
    unique(lane.branch)
    assert.ok(isAbsolute(lane.root) && !lstatSync(lane.root).isSymbolicLink())
    const current = realpathSync(lane.root)
    for (const other of roots) {
      for (const [a,b] of [[current,other],[other,current]]) {
        const rel = relative(a,b)
        assert.ok(isAbsolute(rel) || /^\.\.[\\/]/.test(rel), 'Overlapping worktrees')
      }
    }
    roots.push(current)
    assert.ok(Number.isInteger(lane.port) && lane.port >= 1024 && lane.port <= 65535)
    unique(lane.port)
    for (const resource of ['database', 'redis', 'artifacts', 'dependencies']) {
      assert.match(lane[resource], /^jf_test_[a-z0-9_]+$/)
      unique(lane[resource])
    }
  }
  return packet
}

export function audit(packet, digest, phase) {
  assert.ok(['start','finish'].includes(phase))
  const { base, contract, lanes } = freeze(packet, digest)
  const results = {}
  let common
  for (const [role, { root, branch, paths }] of Object.entries(lanes)) {
    const value = (...args) => git(root,...args).toString().trim()
    const names = (...args) => git(root,...args).toString().split('\0').filter(Boolean)
    assert.equal(realpathSync(root), realpathSync(value('rev-parse','--show-toplevel')))
    const dir = realpathSync(resolve(root,value('rev-parse','--git-common-dir')))
    common ??= dir
    assert.equal(common, dir, 'Unrelated worktree')
    assert.equal(value('symbolic-ref','--short','HEAD'), branch, 'Branch drift')
    assert.equal(value('rev-parse','HEAD'), base, 'Revision drift')
    assert.equal(value('ls-files','-u'), '', 'Unresolved conflict')
    for (const [file, hash] of Object.entries(contract)) {
      assert.equal(hashTracked(root, base, file), hash, 'Unapproved contract')
      assert.equal(sha(git(root,'show',':'+file)), hash, 'Staged contract drift')
    }
    const options = ['--no-ext-diff','--no-renames','--name-only','-z']
    const changed = new Set([...names('diff',...options,'--cached',base,'--'),
      ...names('diff',...options,'--'), ...names('ls-files','-z','--others')])
    if (phase === 'start') assert.equal(changed.size,0,'Dirty starting tree')
    else assert.ok(changed.size,'Missing changes')
    const outputs = {}
    for (const file of changed) {
      pathKey(file)
      assert.ok(paths.includes(file), 'Unassigned write')
      const data = regular(root,file)
      assert.equal(lstatSync(join(root,file)).nlink,1,'Linked file')
      outputs[file] = sha(data)
    }
    results[role] = outputs
  }
  return results
}

// Never promote automatically. Validate evidence before presenting a candidate for owner review.
export function learningReady(item, approval) {
  const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x)
  return /^LESSON-\d{3,}$/.test(item.id) && hash(item.revision) && hash(item.evidence) &&
    item.evaluation === 'PASS' && item.criticalFindings === 0 &&
    approval?.decision === 'ACCEPTED' && approval.lesson === item.id &&
    approval.revision === item.revision && approval.evidence === item.evidence
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [phase, file, digest] = process.argv.slice(2)
  const { readFileSync } = await import('node:fs')
  console.log(JSON.stringify(audit(JSON.parse(readFileSync(file, 'utf8')), digest, phase)))
}
