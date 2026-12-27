import { scalar, type Client } from '../db/transaction.ts'
type Scope = { host: string; path: string; subdomains: boolean }
export type Source = {
  id: string
  key: string
  name: string
  version: number
  domains: string[]
  scopes: Scope[]
  archived: boolean
  enabled: boolean
  verification: string
}
export const readRegistry = (db: Client) =>
  scalar<{ revision: string; sources: Source[] }>(db, 'SELECT repository.registry() AS value')
export const updateSource = (
  db: Client,
  revision: string,
  source: Pick<Source, 'id' | 'name' | 'version' | 'domains' | 'scopes' | 'archived'>
) =>
  scalar<string>(db, 'SELECT repository.edit_source($1,$2,$3,$4,$5,$6,$7) AS value', [
    source.id,
    revision,
    source.version,
    source.name,
    source.archived,
    source.domains,
    JSON.stringify(source.scopes)
  ])

// TASK-020. Use the transaction's checked-out client for every fenced operation.
// JSON is untrusted until parsed against the shared contract at the service boundary.
export function readWebsiteRows(
  db: Client,
  options: {
    id?: string
    filters?: Record<string, string>
    after?: { sortOrder: number; id: string }
    take?: number
  } = {}
) {
  const { id, filters, after, take } = options
  return scalar<unknown>(db, 'SELECT repository.website_read($1,$2,$3,$4,$5) AS value', [
    id ?? null,
    filters ?? {},
    after?.sortOrder ?? null,
    after?.id ?? null,
    id ? 1 : (take ?? 51)
  ])
}

export function lockWebsites(db: Client, revision: string | null, writing: boolean) {
  return scalar<string>(db, 'SELECT repository.website_lock($1,$2) AS value', [revision, writing])
}

export function writeWebsite(
  db: Client,
  command: {
    action: 'create' | 'edit' | 'enabled' | 'verify' | 'archive' | 'restore'
    id: string | null
    revision: string
    version: number | null
    body: object
    confirmZero: boolean
  }
) {
  return scalar<string>(db, 'SELECT repository.website_write($1,$2,$3,$4,$5,$6) AS value', [
    command.action,
    command.id,
    command.revision,
    command.version,
    command.body,
    command.confirmZero
  ])
}
