import { scalar, type Client } from '../db/transaction.ts'
export type Route = {
  id: string
  endpoint_ref: string
  revision: number
  auth_mode: 'AUTHENTICATED' | 'KEYLESS'
  mode: string
  key_id: string | null
  version: number | null
  priority: number
}
export const readEligible = (db: Client, mode: string) =>
  scalar<Route[]>(db, 'SELECT repository.eligible($1) AS value', [mode])
export const providerSettings = (db: Client) =>
  scalar<{
    mode: 'FREE_ONLY'
    version: number
    llm: 'FREE_ONLY'
    models: { connection: string; route: string; priority: number }[]
  }>(db, 'SELECT repository.provider_settings() AS value')
