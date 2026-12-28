import { scalar, type Client } from '../db/transaction.ts'
import { claimRun, type Lease, type Occurrence } from './runs.ts'
export const saveSchedule = (
  db: Client,
  profile: string,
  schedule: Occurrence & { time: string; timezone: string; enabled: boolean }
) =>
  scalar<number>(db, 'SELECT repository.schedule($1,$2,$3,$4,$5,$6,$7) AS value', [
    profile,
    schedule.id,
    schedule.version,
    schedule.time,
    schedule.timezone,
    schedule.due,
    schedule.enabled
  ])
export const recordOccurrence = (
  db: Client,
  lease: Lease,
  revision: string,
  digest: string,
  occurrence: Occurrence
) => claimRun(db, lease, revision, digest, occurrence)
export type Artifact = { profile: string; run: string; id: string; digest: string }
export const attachWorkbook = (db: Client, a: Artifact, bytes: Buffer) =>
  scalar<string>(db, 'SELECT repository.attach($1,$2,$3,$4,$5) AS value', [
    a.profile,
    a.run,
    a.id,
    bytes,
    a.digest
  ])
export const prepareDelivery = (db: Client, a: Artifact, delivery: string) =>
  scalar<string>(db, 'SELECT repository.prepare_mail($1,$2,$3,$4,$5) AS value', [
    a.profile,
    a.run,
    a.id,
    a.digest,
    delivery
  ])
export const recordOutcome = (
  db: Client,
  profile: string,
  delivery: string,
  fence: string,
  state: 'SENDING' | 'UNKNOWN' | 'ACCEPTED' | 'FAILED'
) =>
  scalar<void>(db, 'SELECT repository.mail_state($1,$2,$3,$4) AS value', [
    profile,
    delivery,
    fence,
    state
  ])
