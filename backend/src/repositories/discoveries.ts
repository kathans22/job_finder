import { scalar, type Client } from '../db/transaction.ts'
import { leaseArgs, type Lease } from './runs.ts'
type Hit = { id: string; url: string; isNew: boolean }
// Insertion and per-query observations must share a fenced completion.
export function commitBatch(db: Client, lease: Lease, attempt: string, batch: string, urls: string[]) {
  return scalar<Hit[]>(db, 'SELECT repository.commit_batch($1,$2,$3,$4,$5,$6) AS value', [
    ...leaseArgs(lease),
    attempt,
    batch,
    urls
  ])
}
export const upsertDiscoveries = commitBatch
