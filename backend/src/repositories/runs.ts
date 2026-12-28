import { scalar, type Client } from '../db/transaction.ts'
export type Lease = { profile: string; run: string; fence: string }
export const leaseArgs = (lease: Lease) => [lease.profile, lease.run, lease.fence]
export type Occurrence = { id: string; due: string; version: number }
export const claimRun = (
  db: Client,
  lease: Lease,
  revision: string,
  digest: string,
  occurrence?: Occurrence
) =>
  scalar<string | null>(db, 'SELECT repository.claim($1,$2,$3,$4,$5,$6,$7,$8) AS value', [
    ...leaseArgs(lease),
    revision,
    digest,
    occurrence?.id ?? null,
    occurrence?.due ?? null,
    occurrence?.version ?? null
  ])
export const renewLease = (db: Client, lease: Lease) =>
  scalar<Date>(db, 'SELECT repository.renew($1,$2,$3) AS value', leaseArgs(lease))
export const finishRun = (db: Client, lease: Lease) =>
  scalar<void>(db, 'SELECT repository.finish_run($1,$2,$3) AS value', leaseArgs(lease))
export const appendEvent = (
  db: Client,
  lease: Lease,
  code: 'CLAIMED' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
) => scalar<void>(db, 'SELECT repository.event($1,$2,$3,$4) AS value', [...leaseArgs(lease), code])
type History = { id: string; started: string; status: string; found: string; new: string }
export const readHistory = (db: Client, profile: string, cursor?: Pick<History, 'started' | 'id'>) =>
  scalar<History[]>(db, 'SELECT repository.history($1,$2,$3) AS value', [
    profile,
    cursor?.started ?? null,
    cursor?.id ?? null
  ])
export const createOperation = (
  db: Client,
  lease: Lease,
  site: string,
  domain: string,
  query: string,
  slot: number
) =>
  scalar<string>(db, 'SELECT repository.operation($1,$2,$3,$4,$5,$6,$7) AS value', [
    ...leaseArgs(lease),
    site,
    domain,
    query,
    slot
  ])
