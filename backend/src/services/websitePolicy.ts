import { RE2JS } from 're2js'
import { parse } from 'tldts'
import { RepositoryError } from '../db/errors.ts'

function invalid(): never {
  throw new RepositoryError('INVALID')
}

type Scope = { hostname: string; pathPrefix: string; allowSubdomains: boolean }
type Policy = {
  searchDomains: { searchPrefix: string }[]
  allowedUrlScopes: Scope[]
  jobUrlPatterns: string[]
  excludeUrlPatterns: string[]
  preservedQueryParams: string[]
  removableQueryParams: string[]
}

export function canonicalHost(raw: string) {
  if (raw.length > 253 || !/^[A-Za-z0-9.-]+$/.test(raw)) invalid()
  const host = raw.toLowerCase()
  for (const label of host.split('.')) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label) || label.startsWith('xn--')) invalid()
  }
  const parts = parse(host, { allowPrivateDomains: true, extractHostname: false })
  if (parts.isIp || !parts.domain || (!parts.isIcann && !parts.isPrivate)) invalid()
  return host
}

function pathOnly(value: string) {
  if (value === '/') return value
  if (!value.startsWith('/') || value.includes('//')) invalid()
  const path = value.endsWith('/') ? value.slice(0, -1) : value
  for (const part of path.slice(1).split('/')) {
    if (!/^[a-zA-Z0-9_~.-]+$/.test(part) || part === '.' || part === '..') invalid()
  }
  return path
}

export function canonicalPrefix(value: string) {
  if (value.length > 512) invalid()
  const slash = value.indexOf('/')
  if (slash < 0) return canonicalHost(value)
  const path = pathOnly(value.slice(slash))
  return canonicalHost(value.slice(0, slash)) + (path === '/' ? '' : path)
}

function resultParts(raw: string) {
  if (raw.length > 2048 || /[^\x21-\x7e]|\\/.test(raw)) invalid()
  // Inspect the authority and path before WHATWG processing removes traversal.
  const match = /^(https?):\/\/([a-z0-9.-]+)(?::([0-9]+))?(\/[^?#]*)?(?:\?[^#]*)?(?:#.*)?$/i.exec(raw)
  if (!match) invalid()
  const host = canonicalHost(match[2])
  const protocol = match[1].toLowerCase()
  if (match[3] && match[3] !== (protocol === 'https' ? '443' : '80')) invalid()
  const path = match[4] ?? '/'
  pathOnly(path)
  const url = new URL(raw)
  if (url.hostname !== host || url.pathname !== path || url.username || url.password || url.port)
    invalid()
  return { host, path, url }
}

export function normalizeResult(raw: string, verifiedTrackingNames: readonly string[]) {
  const { url } = resultParts(raw)
  const remove = new Set(verifiedTrackingNames)
  // Do not re-encode or reorder unknown entries, including duplicate identity fields.
  const retained = url.search
    .slice(1)
    .split('&')
    .filter((pair) => !remove.has(pair.split('=', 1)[0]))
  const query = retained.join('&')
  return url.origin + url.pathname + (query ? '?' + query : '')
}

function compile(raw: string) {
  // Restrict repetition before compilation. Never pass user input to native RegExp.
  if (
    !raw ||
    raw.length > 256 ||
    /[^\x20-\x7e]/.test(raw) ||
    /\\[1-9]|\(\?|\)[*+{]|\(\*|\\[pP]|\\Q/.test(raw)
  )
    invalid()
  const counts = raw.match(/\{[^}]*\}/g) ?? []
  if (counts.length > 2 || counts.some((part) => !/^\{(?:[1-9]|[1-5][0-9]|6[0-4])\}$/.test(part)))
    invalid()
  if (raw.replace(/\{[0-9]+\}/g, '').includes('{')) invalid()
  try {
    const pattern = RE2JS.compile(raw)
    if (pattern.groupCount() > 12 || pattern.programSize() > 512 || pattern.test('')) invalid()
    return pattern
  } catch {
    return invalid()
  }
}

function unique(values: string[]) {
  if (new Set(values).size !== values.length) invalid()
}

export function compilePolicy(input: Policy, approvedHosts: readonly string[] = []) {
  if (
    !input.searchDomains.length ||
    input.searchDomains.length > 16 ||
    !input.allowedUrlScopes.length ||
    input.allowedUrlScopes.length > 16 ||
    !input.jobUrlPatterns.length ||
    input.jobUrlPatterns.length > 8 ||
    input.excludeUrlPatterns.length > 8 ||
    input.preservedQueryParams.length > 32 ||
    input.removableQueryParams.length > 32
  )
    invalid()
  const domains = input.searchDomains.map((d) => canonicalPrefix(d.searchPrefix))
  unique(domains)
  const hosts = new Set([...approvedHosts.map(canonicalHost), ...domains.map((d) => d.split('/')[0])])
  const scopes = input.allowedUrlScopes.map((s) => {
    const hostname = canonicalHost(s.hostname)
    if (!hosts.has(hostname) || s.pathPrefix.length > 512) invalid()
    return { ...s, hostname, pathPrefix: pathOnly(s.pathPrefix) }
  })
  unique(scopes.map((s) => s.hostname + s.pathPrefix))
  unique([...input.preservedQueryParams, ...input.removableQueryParams])
  const include = input.jobUrlPatterns.map(compile)
  const exclude = input.excludeUrlPatterns.map(compile)
  // Bound the entire evaluation, including multi-scope owner evidence.
  let remaining = 80
  function check(raw: string) {
    try {
      const { host, path, url } = resultParts(raw)
      const within = scopes.some(
        ({ hostname, pathPrefix, allowSubdomains }) =>
          (host === hostname || (allowSubdomains && host.endsWith('.' + hostname))) &&
          (pathPrefix === '/' || path === pathPrefix || path.startsWith(pathPrefix + '/'))
      )
      if (!within) return 'SCOPE'
      if (/^\/(?:search|company|category|redirect)(?:\/|$)/i.test(path)) return 'EXCLUDED'
      const subject = url.origin + path
      const matches = (pattern: RE2JS) => {
        if (--remaining < 0) invalid()
        return pattern.test(subject)
      }
      if (!include.some(matches)) return 'PATTERN'
      if (exclude.some(matches)) return 'EXCLUDED'
      return 'ACCEPTED'
    } catch {
      return 'INVALID'
    }
  }
  return { domains, scopes, check, exhausted: () => remaining < 0 }
}

export function supportsScope(compiled: boolean, verified: boolean | undefined, configured: boolean) {
  return compiled && verified === true && configured
}
