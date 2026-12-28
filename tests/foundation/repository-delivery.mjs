import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { readProfile, saveProfile } from '../../backend/src/repositories/profiles.ts'
import { claimRun, finishRun } from '../../backend/src/repositories/runs.ts'
import {
  saveSchedule,
  recordOccurrence,
  attachWorkbook,
  prepareDelivery,
  recordOutcome
} from '../../backend/src/repositories/delivery.ts'

export async function deliveryCases(admin, tx, { lease, revision, digest }) {
  const { profile, run } = lease
  await tx((c) => finishRun(c, lease))
  const due = {
    id: randomUUID(),
    version: 0,
    due: '2026-01-01T10:00:00Z',
    time: '10:00',
    timezone: 'UTC',
    enabled: true
  }
  due.version = await tx((c) => saveSchedule(c, profile, due))
  const newLease = () => ({ profile, run: randomUUID(), fence: randomUUID() })
  const jobs = await Promise.allSettled([
    tx((c) => recordOccurrence(c, newLease(), revision, digest, due)),
    tx((c) => claimRun(c, newLease(), revision, digest))
  ])
  assert.equal(jobs.filter((j) => j.status === 'fulfilled' && j.value).length, 1)
  assert.equal(await tx((c) => recordOccurrence(c, newLease(), revision, digest, due)), null)
  const bytes = Buffer.from('synthetic-workbook')
  const artifact = {
    profile,
    run,
    id: randomUUID(),
    digest: createHash('sha256').update(bytes).digest('hex')
  }
  await assert.rejects(
    tx((c) => attachWorkbook(c, artifact, Buffer.alloc(1))),
    { reason: 'INVALID' }
  )
  await tx((c) => attachWorkbook(c, artifact, bytes))
  const key = randomUUID()
  const prepare = (id) => tx((c) => prepareDelivery(c, artifact, id))
  await assert.rejects(prepare(key), { reason: 'DENIED' })
  await admin.query(
    `UPDATE profiles SET recipient='fixture@example.invalid',confirmed_recipient='fixture@example.invalid',
    recipient_confirmed_at=now() WHERE id=$1`,
    [profile]
  )
  await prepare(key)
  await assert.rejects(prepare(key), { reason: 'CONFLICT' })
  const fence = randomUUID()
  const outcome = (id, state) => tx((c) => recordOutcome(c, profile, id, fence, state))
  await outcome(key, 'SENDING')
  await outcome(key, 'UNKNOWN')
  await assert.rejects(outcome(key, 'SENDING'), { reason: 'STALE' })
  const revoked = await prepare(randomUUID())
  const current = await tx(readProfile)
  await tx((c) => saveProfile(c, { ...current, recipient: null, consent: false }))
  await assert.rejects(outcome(revoked, 'SENDING'), { reason: 'INVALID' })
  console.log(
    'TEST-017 active slot, occurrence, verified artifact, recipient revocation and ambiguous delivery passed'
  )
}
