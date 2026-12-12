import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { regular, checkBytes } from './check-frozen-contract.mjs'

function canonical(file) {
  if (typeof file !== 'string' || !file || /[\\:\x00-\x1f]/.test(file) ||
      file.split('/').some(p => !p || /[. ]$/.test(p))) throw Error('Ownership path invalid')
  return file
}

export function checkPaths(packet, files) {
  const allowed = new Set(packet.allowedPaths.map(canonical))
  const protectedPaths = packet.protectedPaths.map(p => p.toLowerCase())
  for (const file of files) {
    const key = canonical(file).toLowerCase()
    if (!allowed.has(file) || protectedPaths.some(p => p.endsWith('/') ? key.startsWith(p) : p === key)) {
      throw Error('Ownership violation outside approved files')
    }
  }
}

export function checkTree(root, git, revision, policy) {
  const names = (...args) => git(...args).toString().split('\0').filter(Boolean)
  const diff = (...args) => names('diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', ...args, '--')
  const changed = new Set([...diff(revision, 'HEAD'), ...diff('--cached', 'HEAD'), ...diff()])
  // Include both sides of renames. Check each commit, even if later reverted.
  for (const id of git('rev-list', revision + '..HEAD').toString().trim().split(/\s+/).filter(Boolean)) {
    for (const file of diff(id + '^', id)) changed.add(file)
  }
  checkPaths(policy, changed)
  for (const file of changed) if (existsSync(join(root, file))) regular(root, file)
  const local = Object.entries(policy.localOnly)
  const originals = local.filter(([file]) => existsSync(join(root, file)))
  if (originals.length && originals.length !== local.length) throw Error('Incomplete local reference set')
  for (const [file, hash] of originals) checkBytes(regular(root, file), hash)
  const untracked = names('ls-files', '--others', '--exclude-standard', '-z')
  // Inspect protected locations even if a local exclude pattern hides new files.
  const hidden = names('ls-files', '--others', '--ignored', '--exclude-standard', '-z',
    '--', ...policy.protectedPaths, 'scripts/governance/', 'docs/tracking/')
  checkPaths(policy, hidden)
  const additions = untracked.filter(file => !Object.hasOwn(policy.localOnly, file))
  checkPaths(policy, additions)
  for (const file of additions) regular(root, file)
  return originals.length
}
