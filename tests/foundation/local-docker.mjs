export function localEndpoint(host, inspect) {
  const context = inspect()
  const local = value => typeof value === 'string' &&
    (/^npipe:\/\/\/\/\.\/pipe\/(docker_engine|dockerDesktopLinuxEngine)$/.test(value) ||
     /^unix:\/\/\/(var\/run|run|run\/user\/\d+)\/docker\.sock$/.test(value))
  if (!local(context) || (host && (!local(host) || host !== context))) {
    throw Error('Verification requires an unambiguous local Docker socket')
  }
  return context
}
