import { scalar, type Client } from '../db/transaction.ts'
import type { Occurrence } from './runs.ts'
import type { Action, Lane, Ticket, Lease } from '../queue/contracts.ts'

export const submitFixture = (
  c: Client,
  profile: string,
  run: string,
  revision: string,
  digest: string,
  due?: Occurrence
) =>
  scalar<string | null>(c, 'SELECT execution.submit($1,$2,$3,$4,$5,$6,$7) AS value', [
    profile,
    run,
    revision,
    digest,
    due?.id ?? null,
    due?.due ?? null,
    due?.version ?? null
  ])
export const control = (c: Client, profile: string, run: string, mode: 'signal' | 'cancel') =>
  scalar<void>(c, 'SELECT execution.control($1,$2,$3) AS value', [profile, run, mode])
export const register = (c: Client, ns: string, binding: string) =>
  scalar<string>(c, 'SELECT execution.register($1,$2) AS value', [ns, binding])
export const observe = (c: Client, w: string, mode: 'beat' | 'sweep' | 'complete' | 'drain') =>
  scalar<void>(c, 'SELECT execution.observe($1,$2) AS value', [w, mode])
export const listDue = (c: Client, w: string, lane: Lane) =>
  scalar<Ticket[]>(c, 'SELECT execution.due($1,$2) AS value', [w, lane])
export const ack = (c: Client, w: string, t: Ticket, replace = false) =>
  scalar<boolean>(c, 'SELECT execution.ack($1,$2,$3,$4,$5) AS value', [
    w,
    t.id,
    t.generation,
    t.ticket,
    replace
  ])
export const claimAction = (
  c: Client,
  w: string,
  lane: Lane,
  t: { id: string; generation: number; action: Action; logical: string }
) =>
  scalar<Lease | null>(c, 'SELECT execution.claim($1,$2,$3,$4,$5,$6) AS value', [
    w,
    t.id,
    t.generation,
    t.action,
    lane,
    t.logical
  ])
export const transition = (
  c: Client,
  w: string,
  a: Lease,
  mode: 'beat' | 'dispatch' | 'retry' | 'defer' | 'pending' | 'finish' | 'fail',
  ref?: Buffer
) =>
  scalar<void>(c, 'SELECT execution.transition($1,$2,$3,$4,$5,$6) AS value', [
    w,
    a.id,
    a.epoch,
    a.fence,
    mode,
    ref ?? null
  ])
export const late = (c: Client, w: string, a: Lease, ref: Buffer) =>
  scalar<boolean>(c, 'SELECT execution.late($1,$2,$3,$4,$5) AS value', [
    a.id,
    w,
    a.fence,
    a.attempt,
    ref
  ])
export type Observation = {
  now: string
  heartbeat: string | null
  maintenance: string | null
  reconciled: string | null
  draining: boolean
  queued: number
  oldest: string | null
  orphan: boolean
}
export const readStatus = (c: Client) => scalar<Observation>(c, 'SELECT execution.status() AS value')
