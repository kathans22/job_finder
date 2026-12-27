import { createHash } from 'node:crypto'
import {
  type WebsiteDraft,
  type WebsiteSource,
  type websiteValidation,
  validationResult
} from '@job/shared'
import type { z } from 'zod'
import { RepositoryError } from '../db/errors.ts'
import { compilePolicy } from './websitePolicy.ts'

export function editable(s: WebsiteSource): WebsiteDraft {
  const {
    key,
    name,
    sortOrder,
    jobUrlPatterns,
    excludeUrlPatterns,
    preservedQueryParams,
    removableQueryParams,
    maxQueries,
    maxPages,
    allowedUrlScopes
  } = s
  return {
    key,
    name,
    sortOrder,
    jobUrlPatterns,
    excludeUrlPatterns,
    preservedQueryParams,
    removableQueryParams,
    maxQueries,
    maxPages,
    allowedUrlScopes,
    searchDomains: s.searchDomains.map(({ id, searchPrefix, enabled, sortOrder }) => ({
      id,
      searchPrefix,
      enabled,
      sortOrder
    }))
  }
}

// The only additional independently approved country scope in migration 003.
export function policy(draft: WebsiteDraft) {
  if (
    draft.removableQueryParams.some(
      (name) => !['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].includes(name)
    ) ||
    Array.from(draft.name).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    throw new RepositoryError('INVALID')
  const hosts =
    draft.key === 'glassdoor' &&
    draft.searchDomains.some((d) => d.searchPrefix.toLowerCase() === 'glassdoor.com')
      ? ['glassdoor.co.in']
      : []
  return compilePolicy(draft, hosts)
}

export function validateExamples({ draft, examples }: z.infer<typeof websiteValidation>) {
  const compiled = policy(draft)
  return validationResult.parse({
    examples: examples.map((value, index) => ({ index, reason: compiled.check(value) })),
    compatibility: compiled.domains.some((p) => p.includes('/'))
      ? 'MANDATORY_SCOPE_UNSUPPORTED'
      : 'NO_PROVIDER'
  })
}

// Local representative paths only. Never use owner-pasted URLs as verification evidence.
const samples = new Map([
  ['linkedin.com', '/jobs/view/41'],
  ['indeed.com', '/viewjob'],
  ['glassdoor.com', '/job-listing/41'],
  ['glassdoor.co.in', '/job-listing/41'],
  ['boards.greenhouse.io', '/sample/jobs/41'],
  ['job-boards.greenhouse.io', '/sample/jobs/41'],
  ['jobs.lever.co', '/sample/' + 'a'.repeat(36)],
  ['jobs.ashbyhq.com', '/sample/' + 'a'.repeat(36)],
  ['myworkdayjobs.com', '/job/41'],
  ['bamboohr.com', '/careers/41'],
  ['smartrecruiters.com', '/sample/41'],
  ['naukri.com', '/job-listings-41'],
  ['internshala.com', '/internship/detail/41'],
  ['foundit.in', '/job/41']
])
export function fixtureChecks(draft: WebsiteDraft) {
  const compiled = policy(draft)
  const positives = compiled.scopes.map(({ hostname, pathPrefix, allowSubdomains }) => {
    const host = hostname === 'smartrecruiters.com' && allowSubdomains ? 'jobs.' + hostname : hostname
    const path =
      pathPrefix === '/'
        ? (samples.get(hostname) ?? '/jobs/41')
        : hostname === 'linkedin.com' && pathPrefix === '/jobs'
          ? '/jobs/view/41'
          : pathPrefix + '/41'
    return { hostname, path, reason: compiled.check('https://' + host + path) }
  })
  const first = compiled.scopes[0]
  const base = 'https://' + first.hostname
  const negative = [
    compiled.check(base + '.invalid/jobs/41'),
    compiled.check(base + (first.pathPrefix === '/' ? '' : first.pathPrefix) + '/fixture-nonjob')
  ]
  const examples = [...positives.slice(0, 3).map((p) => p.reason), ...negative].map((reason, index) => ({
    index,
    reason
  }))
  const passed =
    !compiled.exhausted() &&
    positives.every((p) => p.reason === 'ACCEPTED') &&
    negative.every((r) => r !== 'ACCEPTED')
  const supported = compiled.domains.map((prefix) =>
    positives.some(
      (p) =>
        p.reason === 'ACCEPTED' &&
        prefix.split('/')[0] === p.hostname &&
        (p.hostname + p.path === prefix || (p.hostname + p.path).startsWith(prefix + '/'))
    )
  )
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify([
        'offline-v1',
        [...compiled.domains].sort(),
        compiled.scopes.map((s) => [s.hostname, s.pathPrefix, s.allowSubdomains]).sort(),
        draft.jobUrlPatterns,
        draft.excludeUrlPatterns,
        draft.preservedQueryParams,
        draft.removableQueryParams
      ])
    )
    .digest('hex')
  return { passed, supported, examples, fingerprint }
}
