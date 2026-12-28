import { scalar, type Client } from '../db/transaction.ts'
import { leaseArgs, type Lease } from './runs.ts'
import type { Route } from './providers.ts'
export type Hold = { lease: Lease; op: string; attempt: string; route: Route; bound: string }
function admit(db: Client, h: Hold, dispatch: boolean) {
  const { route: c } = h
  return scalar<string>(
    db,
    'SELECT repository.admit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS value',
    [
      ...leaseArgs(h.lease),
      h.op,
      h.attempt,
      c.id,
      c.endpoint_ref,
      c.revision,
      c.mode,
      c.key_id,
      c.version,
      h.bound,
      dispatch
    ]
  )
}
export const reserve = (db: Client, h: Hold) => admit(db, h, false)
export const authorizeDispatch = (db: Client, h: Hold) => admit(db, h, true)
export const settle = (
  db: Client,
  lease: Lease,
  attempt: string,
  evidence: number,
  receipt: string,
  result: 'CONFIRMED' | 'UNCERTAIN' | 'RELEASED'
) =>
  scalar<boolean>(db, 'SELECT repository.settle($1,$2,$3,$4,$5,$6,$7) AS value', [
    ...leaseArgs(lease),
    attempt,
    evidence,
    receipt,
    result
  ])
