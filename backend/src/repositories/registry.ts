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
