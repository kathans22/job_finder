import { type WebsiteSource } from '@job/shared'
import type { Client } from '../db/transaction.ts'
import { RepositoryError } from '../db/errors.ts'
import { lockWebsites } from '../repositories/registry.ts'
import { registryRows } from './websites.ts'
import { editable, fixtureChecks } from './websiteEvidence.ts'

function freeze<T>(value: T): Readonly<T> {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}

function effective(source: WebsiteSource, queries: number, pages: number) {
  const draft = editable(source)
  const proof = fixtureChecks(draft)
  const searchDomains = draft.searchDomains.filter((_, i) => {
    const d = source.searchDomains[i]
    if (!d.enabled || d.verificationStatus !== 'VERIFIED' || !d.verificationEvidence) return false
    if (!proof.supported[i]) throw new RepositoryError('UNAVAILABLE')
    return true
  })
  if (
    !source.eligible ||
    source.archivedAt ||
    !source.enabled ||
    source.verificationStatus !== 'VERIFIED' ||
    !source.verificationEvidence ||
    !proof.passed ||
    !searchDomains.length
  )
    throw new RepositoryError('UNAVAILABLE')
  return {
    ...draft,
    id: source.id,
    version: source.version,
    searchDomains,
    fingerprint: proof.fingerprint,
    maxQueries: Math.min(10, queries, draft.maxQueries ?? queries),
    maxPages: Math.min(10, pages, draft.maxPages ?? pages)
  }
}

// Caller keeps the shared lock through draft approval and eventual dispatch.
export async function websiteSnapshot(
  db: Client,
  expected: string | null,
  queries: number,
  pages: number
) {
  if (![queries, pages].every((v) => Number.isSafeInteger(v) && v > 0))
    throw new RepositoryError('INVALID')
  const revision = await lockWebsites(db, expected, false)
  const sources: ReturnType<typeof effective>[] = []
  let after: { id: string; sortOrder: number } | undefined
  let bytes = 128
  for (;;) {
    const view = await registryRows(db, { filters: { eligible: 'true' }, after, take: 50 })
    if (view.revision !== revision) throw new RepositoryError('STALE')
    for (const source of view.items) {
      const item = effective(source, queries, pages)
      bytes += Buffer.byteLength(JSON.stringify(item)) + 1
      if (bytes > 1024 * 1024) throw new RepositoryError('CAPACITY')
      sources.push(item)
    }
    if (sources.length === view.eligibleCount) break
    after = view.items.at(-1)
    if (!after || sources.length > view.eligibleCount) throw new RepositoryError('UNAVAILABLE')
  }
  if (!sources.length) throw new RepositoryError('CAPACITY')
  return freeze({ policyVersion: 'offline-v1', revision, sources })
}
