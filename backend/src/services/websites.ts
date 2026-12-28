import { createHash, createHmac, randomBytes } from 'node:crypto'
import { setImmediate as yieldToIO } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import {
  revision,
  websiteCreate,
  websiteEdit,
  websiteArchive,
  websiteToggle,
  websiteReview,
  websiteRestore,
  websiteFilters,
  websiteResult,
  type WebsitePage,
  websiteSource,
  registrySetup,
  type WebsiteSource,
  type WebsiteDraft
} from '@job/shared'
import type { Client } from '../db/transaction.ts'
import { RepositoryError, sqlState } from '../db/errors.ts'
import { lockWebsites, readWebsiteRows, writeWebsite } from '../repositories/registry.ts'
import { editable, fixtureChecks, policy } from './websiteEvidence.ts'

export class MissingWebsite extends RepositoryError {}
export class ConfirmZero extends RepositoryError {}
export class BadCursor extends RepositoryError {}
const rows = z.strictObject({
  revision,
  eligibleCount: z.int().nonnegative(),
  items: z.array(websiteSource).max(51),
  binding: websiteResult.shape.review.unwrap().omit({ examples: true }).nullable()
})

export async function registryRows(db: Client, options: Parameters<typeof readWebsiteRows>[1]) {
  return rows.parse(await readWebsiteRows(db, options))
}
function setup(eligibleCount: number) {
  return registrySetup.parse({ state: eligibleCount ? 'ready' : 'empty', eligibleCount })
}
export async function websiteSetup(db: Client) {
  return setup((await registryRows(db, { take: 0 })).eligibleCount)
}

const position = z.strictObject({
  sortOrder: z.int32(),
  id: z.uuid(),
  revision,
  filter: z.string().length(64)
})
const cursorKey = randomBytes(32)
function encode(value: z.infer<typeof position>) {
  const bytes = Buffer.from(JSON.stringify(value))
  return Buffer.concat([createHmac('sha256', cursorKey).update(bytes).digest(), bytes]).toString(
    'base64url'
  )
}
function decode(raw: string, filter: string) {
  try {
    const value = position.parse(JSON.parse(Buffer.from(raw, 'base64url').subarray(32).toString()))
    if (encode(value) === raw && value.filter === filter) return value
  } catch {
    /* malformed or expired cursor */
  }
  throw new BadCursor('INVALID')
}
// Validate even the lookahead row, but avoid processing an entire page in a
// single I/O callback when several clients request large pages together.
const pageEnvelope = rows.extend({ items: z.array(z.unknown()).max(51) })
async function listRows(db: Client, options: Parameters<typeof readWebsiteRows>[1]) {
  const page = pageEnvelope.parse(await readWebsiteRows(db, options))
  const items: WebsiteSource[] = []
  for (const row of page.items) {
    if (items.length % 8 === 0) await yieldToIO()
    items.push(websiteSource.parse(row))
  }
  return { ...page, items }
}

export async function listWebsites(db: Client, input: z.infer<typeof websiteFilters>) {
  const { cursor, limit, ...filters } = input
  const filter = createHash('sha256')
    .update(JSON.stringify([limit, filters]))
    .digest('hex')
  const after = cursor ? decode(cursor, filter) : undefined
  const result = await listRows(db, { filters, after, take: Number(limit) + 1 })
  if (after && after.revision !== result.revision) throw new RepositoryError('STALE')
  const items: WebsiteSource[] = []
  let remaining = 512 * 1024 - 1024
  for (const item of result.items) {
    const bytes = Buffer.byteLength(JSON.stringify(item)) + 1
    if (bytes > remaining || items.length === Number(limit)) break
    items.push(item)
    remaining -= bytes
  }
  const tail = items.at(-1)
  if (!tail && result.items.length) throw new RepositoryError('UNAVAILABLE')
  const nextCursor =
    tail && items.length < result.items.length
      ? encode({ sortOrder: tail.sortOrder, id: tail.id, revision: result.revision, filter })
      : null
  // listRows already validated every source. Avoid cloning the page a second time.
  return {
    revision: result.revision,
    items,
    setup: setup(result.eligibleCount),
    nextCursor
  } satisfies WebsitePage
}

async function load(db: Client, id: string) {
  const { revision, items, binding, eligibleCount } = await registryRows(db, { id })
  const source = items[0]
  if (!source) throw new MissingWebsite('INVALID')
  if (!binding) throw new RepositoryError('UNAVAILABLE')
  return { revision, source, binding, eligibleCount }
}
export async function websiteDetail(db: Client, id: string) {
  const { source, revision, binding } = await load(db, id)
  const review = source.archivedAt
    ? null
    : { ...binding, examples: fixtureChecks(editable(source)).examples }
  const result = websiteResult.parse({ source, revision, review })
  if (Buffer.byteLength(JSON.stringify(result)) > 64 * 1024 - 128)
    throw new RepositoryError('UNAVAILABLE')
  return result
}
export const commands = {
  create: websiteCreate,
  edit: websiteEdit,
  enabled: websiteToggle,
  archive: websiteArchive,
  restore: websiteRestore,
  verify: websiteReview
}

function normalized(draft: WebsiteDraft, previous?: WebsiteDraft) {
  const compiled = policy(draft)
  for (const key of ['searchDomains', 'allowedUrlScopes'] as const) {
    const ids = draft[key].flatMap((c) => (c.id ? [c.id] : []))
    if (new Set(ids).size !== ids.length || ids.some((id) => !previous?.[key].some((c) => c.id === id)))
      throw new RepositoryError('INVALID')
  }
  const body = {
    ...draft,
    allowedUrlScopes: compiled.scopes,
    searchDomains: draft.searchDomains.map((d, i) => ({ ...d, searchPrefix: compiled.domains[i] }))
  }
  if (previous) {
    const sorted = (d: WebsiteDraft) => ({
      ...d,
      allowedUrlScopes: [...d.allowedUrlScopes].sort((a, b) => (a.id ?? '').localeCompare(b.id ?? '')),
      searchDomains: [...d.searchDomains].sort((a, b) => (a.id ?? '').localeCompare(b.id ?? ''))
    })
    if (isDeepStrictEqual(sorted(body), sorted(previous))) throw new RepositoryError('INVALID')
  }
  return body
}

// Preserve the action as a discriminant even for restore, whose input is
// a structural subset of every other update. Only accept its own strict DTO.
function parseCommand(action: keyof typeof commands, raw: unknown) {
  function read<K extends keyof typeof commands, T>(kind: K, schema: z.ZodType<T>) {
    const parsed = schema.safeParse(raw)
    if (!parsed.success) throw new RepositoryError('INVALID')
    return { kind, data: parsed.data }
  }
  switch (action) {
    case 'create':
      return read(action, commands.create)
    case 'edit':
      return read(action, commands.edit)
    case 'enabled':
      return read(action, commands.enabled)
    case 'archive':
      return read(action, commands.archive)
    case 'restore':
      return read(action, commands.restore)
    case 'verify':
      return read(action, commands.verify)
  }
}

export async function mutateWebsite(
  db: Client,
  action: keyof typeof commands,
  id: string | null,
  raw: unknown
) {
  const command = parseCommand(action, raw)
  const input = command.data
  const revision = await lockWebsites(db, input.expectedRevision, true)
  const current = id ? await load(db, id) : null
  const version = 'expectedVersion' in input ? input.expectedVersion : null
  const confirmZero = 'confirmZero' in input && input.confirmZero === true
  let body: object = {}
  if (command.kind === 'create') {
    const draft: WebsiteDraft & { expectedRevision?: string } = { ...command.data }
    delete draft.expectedRevision
    body = normalized(draft)
  } else {
    if (
      !current ||
      current.source.version !== version ||
      !!current.source.archivedAt !== (action === 'restore')
    )
      throw new RepositoryError('STALE')
    const source = current.source
    const previous = editable(source)
    if (command.kind === 'edit') {
      body = normalized({ ...previous, ...command.data.changes }, previous)
    } else if (command.kind === 'enabled') {
      if (source.enabled === command.data.enabled) throw new RepositoryError('INVALID')
      body = { enabled: command.data.enabled }
    } else if (command.kind === 'verify') {
      const { decision, reference, prefixes } = command.data
      const check = fixtureChecks(previous)
      if (
        reference !== current.binding.reference ||
        prefixes.some(
          (p) => !current.binding.prefixes.some((b) => p.id === b.id && p.reference === b.reference)
        )
      )
        throw new RepositoryError('DENIED')
      if (
        new Set(prefixes.map((p) => p.id)).size !== prefixes.length ||
        (decision === 'VERIFIED' && !check.passed) ||
        prefixes.some(
          (p) =>
            p.decision === 'VERIFIED' &&
            (!check.passed || !check.supported[source.searchDomains.findIndex((d) => d.id === p.id)])
        )
      )
        throw new RepositoryError('INVALID')
      body = { decision, reference, prefixes }
    }
  }
  try {
    const saved = await writeWebsite(db, { action, id, version, body, revision, confirmZero })
    return await websiteDetail(db, saved)
  } catch (error) {
    // Both counters and lifecycle were checked under the same singleton lock.
    if (
      sqlState(error) === 'JF001' &&
      !confirmZero &&
      current?.source.eligible &&
      current.eligibleCount === 1
    )
      throw new ConfirmZero('STALE')
    throw error
  }
}
