// Inspect argument arrays only. Never execute a proposed command.
export function checkAction(argv) {
  const args = argv.map(x => x.toLowerCase())
  const command = args.join(' ')
  if (/^(?:[^ ]*[\\/])?git(?:\.exe)? config (?:--get |get )user\.(name|email)$/.test(command)) return
  if (/user\.(name|email)|git_(?:author|committer)_(?:name|email)|--author\b|--reset-author/.test(command)) {
    throw Error('Git identity mutation denied')
  }
  if (/\bconfig\b|--force|\s-f\b|\s\+|--no-verify|\b(reset|clean|rebase|merge|stash)\b|--amend|--global|--system|co-authored-by:/.test(command)) {
    throw Error('Git policy denies operation')
  }
  if (args[0] !== 'git' || !['status', 'diff', 'show', 'log', 'rev-parse'].includes(args[1])) {
    throw Error('Unrecognized operation, coordinator review required')
  }
}

export function checkGit(git, revision, policy) {
  const value = (...args) => git(...args).toString().trim()
  if (value('branch', '--show-current') !== policy.branch ||
      value('remote', 'get-url', '--all', 'origin') !== policy.origin ||
      value('remote', 'get-url', '--push', '--all', 'origin') !== policy.origin) {
    throw Error('Unexpected Git branch or remote')
  }
  if (value('rev-parse', revision + '^') !== policy.base) throw Error('Invalid baseline parent')
  git('merge-base', '--is-ancestor', revision, 'HEAD')
  const expected = value('show', '-s', '--format=%an <%ae>', policy.base)
  const configured = value('config', '--get', 'user.name') + ' <' + value('config', '--get', 'user.email') + '>'
  if (expected !== configured) throw Error('Configured identity mismatch')
  for (const role of ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT']) {
    if (!value('var', role).startsWith(expected + ' ')) throw Error('Effective identity mismatch')
  }
  const ids = value('rev-list', policy.base + '..HEAD').split('\n')
  for (const id of ids) {
    const [author, committer, parents, body] =
      value('show', '-s', '--format=%an <%ae>%x00%cn <%ce>%x00%P%x00%B', id).split('\0')
    if (author !== expected || committer !== expected) throw Error('Historical identity mismatch')
    if (parents.includes(' ') || /^co-authored-by:/im.test(body) ||
        !/^(docs|test|feat|fix|chore)\(governance\): .+/u.test(body) || !body.includes(policy.taskId)) {
      throw Error('Unexpected merge or commit metadata')
    }
  }
}
