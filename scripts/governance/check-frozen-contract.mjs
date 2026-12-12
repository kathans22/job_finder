import { createHash } from 'node:crypto'
import { readFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'

export const sha = bytes => createHash('sha256').update(bytes).digest('hex')

export function checkBytes(bytes, expected) {
  if (sha(bytes) !== expected) throw Error('Frozen contract changed')
}

// No checkout filters, symlink following or candidate-supplied digest.
export function regular(root, file) {
  let path = root
  for (const part of file.split('/')) {
    path = join(path, part)
    if (lstatSync(path).isSymbolicLink()) throw Error('Unsafe path')
  }
  if (!lstatSync(path).isFile()) throw Error('Expected regular file')
  return readFileSync(path)
}

export function checkFrozen(root, git, revision, policy) {
  for (const file of policy.frozen) {
    const digest = sha(git('show', revision + ':' + file))
    for (const source of ['HEAD:', ':']) checkBytes(git('show', source + file), digest)
    // Git for Windows can materialize a LF blob as CRLF in a checkout.
    const bytes = regular(root, file)
    if (sha(bytes) !== digest) {
      const normalized = Buffer.from(bytes.toString('latin1').replaceAll('\r\n', '\n'), 'latin1')
      checkBytes(normalized, digest)
    }
  }
}
