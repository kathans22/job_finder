import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { row } from './entities.mjs'
import { readProfile, saveProfile, replaceResume } from '../../backend/src/repositories/profiles.ts'
import { readRegistry, updateSource } from '../../backend/src/repositories/registry.ts'
import {
  claimRun,
  renewLease,
  appendEvent,
  createOperation
} from '../../backend/src/repositories/runs.ts'

export async function registryCases(admin, tx, { profile, other, site }) {
  const registry = await tx(readRegistry)
  const src = registry.sources.find((s) => s.id === site.id)
  const edit = (name, domains = ['indeed.com']) =>
    tx((c) => updateSource(c, registry.revision, { ...src, name, domains }))
  await assert.rejects(edit('invalid', ['indeed.com', 'indeed.com']), { reason: 'CONFLICT' })
  assert.deepEqual(await tx(readRegistry), registry)
  const [a, b, view] = await Promise.allSettled([edit('first'), edit('second'), tx(readRegistry)])
  assert.equal([a, b].filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal([a, b].find((r) => r.status === 'rejected').reason.reason, 'STALE')
  const after = await tx(readRegistry)
  assert.equal(BigInt(after.revision), BigInt(registry.revision) + 1n)
  assert.deepEqual(view.value, view.value.revision === registry.revision ? registry : after)
  const archived = after.sources.find((s) => s.id === site.id)
  const archivedRev = await tx((c) => updateSource(c, after.revision, { ...archived, archived: true }))
  const archivedSource = (await tx(readRegistry)).sources.find((s) => s.id === site.id)
  assert.equal(archivedSource.archived, true)
  assert.equal(archivedSource.key, src.key)
  const restoredRev = await tx((c) =>
    updateSource(c, archivedRev, { ...archivedSource, archived: false })
  )
  const restored = (await tx(readRegistry)).sources.find((s) => s.id === site.id)
  assert.equal(restored.key, src.key)
  assert.equal(restored.archived, false)
  assert.equal(restored.enabled, false)
  const old = await tx(readProfile)
  assert.equal(old.id, profile)
  await assert.rejects(
    tx((c) => saveProfile(c, { ...old, id: other, consent: false, recipient: null })),
    { reason: 'DENIED' }
  )
  await admin.query('UPDATE profiles SET active=false WHERE id=$1', [profile])
  const input = {
    id: randomUUID(),
    revision: '0',
    roles: ["test' OR true --"],
    locations: ['local'],
    consent: true,
    recipient: null
  }
  const init = await Promise.allSettled([
    tx((c) => saveProfile(c, input)),
    tx((c) => saveProfile(c, { ...input, id: randomUUID() }))
  ])
  assert.equal(init.filter((r) => r.status === 'fulfilled').length, 1)
  const p = await tx(readProfile)
  assert.deepEqual(p.roles, input.roles)
  const file = { id: randomUUID(), size: 9, sha256: 'a'.repeat(64) }
  await tx((c) => replaceResume(c, p, file))
  await admin.query("UPDATE resumes SET extracted_text='synthetic-canary' WHERE id=$1", [file.id])
  const updated = await tx(readProfile)
  await tx((c) => replaceResume(c, updated, null))
  assert.deepEqual(
    await row(admin, 'SELECT is_active,extracted_text FROM resumes WHERE id=$1', [file.id]),
    { is_active: false, extracted_text: null }
  )
  await assert.rejects(
    tx((c) => saveProfile(c, { ...p, recipient: null, consent: false })),
    { reason: 'STALE' }
  )
  const lease = { profile: p.id, run: randomUUID(), fence: randomUUID() }
  const digest = 'b'.repeat(64)
  await tx((c) => claimRun(c, lease, restoredRev, digest))
  await tx((c) => renewLease(c, lease))
  await tx((c) => appendEvent(c, lease, 'CLAIMED'))
  await assert.rejects(
    tx((c) => renewLease(c, { ...lease, profile: other })),
    { reason: 'DENIED' }
  )
  await assert.rejects(
    tx((c) => renewLease(c, { ...lease, fence: randomUUID() })),
    { reason: 'STALE' }
  )
  const operation = (text, slot) =>
    tx((c) => createOperation(c, lease, site.id, 'indeed.com', text, slot))
  await assert.rejects(operation('invalid', 1), { reason: 'DENIED' })
  for (const table of ['website_sources', 'website_search_domains']) {
    const target = table === 'website_sources' ? 'id' : 'website_id'
    await admin.query(
      `UPDATE ${table} SET enabled=true,verification_status='VERIFIED',
      verified_at=clock_timestamp(),verification_evidence='fixture' WHERE ${target}=$1`,
      [site.id]
    )
  }
  console.log('TEST-017 profile, registry race, snapshot rollback and run fencing passed')
  return { lease, operation, revision: restoredRev, digest }
}
