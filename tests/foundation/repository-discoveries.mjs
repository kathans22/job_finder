import assert from 'node:assert/strict'
import { row } from './entities.mjs'
import { readHistory } from '../../backend/src/repositories/runs.ts'
import { commitBatch } from '../../backend/src/repositories/discoveries.ts'

export async function discoveryCases(admin, tx, { lease, success, next }) {
  const urls = ['https://example.invalid/1', 'https://example.invalid/2', 'https://example.invalid/1']
  const batch = 'd'.repeat(64)
  const add = (c, h, values) => commitBatch(c, lease, h.attempt, batch, values)
  const submit = (h, values) => tx((c) => add(c, h, values))
  await assert.rejects(
    tx(async (c) => {
      await add(c, success, urls)
      throw Error('synthetic rollback')
    }),
    { reason: 'UNAVAILABLE' }
  )
  const counts = () =>
    row(admin, 'SELECT found_count,new_count FROM search_runs WHERE id=$1', [lease.run])
  assert.deepEqual(await counts(), { found_count: '0', new_count: '0' })
  // Force failure after URL insertion, before aggregate counts. Only in the disposable project.
  await admin.query(`CREATE FUNCTION fixture_fail_hit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE check_violation; END $$;
    CREATE TRIGGER fixture_block_hit BEFORE INSERT ON query_url_hits
    FOR EACH ROW EXECUTE FUNCTION fixture_fail_hit()`)
  try {
    await assert.rejects(submit(success, urls), { reason: 'INVALID' })
  } finally {
    await admin.query('DROP TRIGGER fixture_block_hit ON query_url_hits')
  }
  assert.equal(
    (await row(admin, 'SELECT count(*) FROM discovered_urls WHERE profile_id=$1', [lease.profile]))
      .count,
    '0'
  )
  assert.deepEqual(await counts(), { found_count: '0', new_count: '0' })
  if (process.argv.includes('--plans')) {
    const batchUrls = Array.from({ length: 500 }, (_, i) => 'https://example.invalid/measure/' + i)
    const start = performance.now()
    let inserted = 0
    await assert.rejects(
      tx(async (c) => {
        const results = await add(c, success, batchUrls)
        inserted = results.length
        throw Error('undo synthetic batch')
      }),
      { reason: 'UNAVAILABLE' }
    )
    assert.deepEqual(await counts(), { found_count: '0', new_count: '0' })
    assert.equal(inserted, 500)
    console.log(
      'PERF-004 500 URL transaction and deliberate rollback ms',
      Math.round(performance.now() - start)
    )
  }
  const [one, two] = await Promise.all([submit(success, urls), submit(next, [...urls].reverse())])
  assert.equal(one.length, 2)
  assert.ok(one.every((h) => h.isNew))
  assert.deepEqual(one, two)
  assert.deepEqual(await submit(success, urls), one)
  await assert.rejects(submit(success, [urls[0]]), { reason: 'STALE' })
  assert.deepEqual(await counts(), { found_count: '2', new_count: '2' })
  assert.equal(
    (await row(admin, 'SELECT count(*) FROM query_url_hits WHERE run_id=$1', [lease.run])).count,
    '4'
  )
  assert.equal(
    (await row(admin, 'SELECT count(*) FROM discovered_urls WHERE normalized_url=$1', [urls[0]])).count,
    '2'
  )
  const history = await tx((c) => readHistory(c, lease.profile))
  assert.equal(history[0].found, '2')
  assert.deepEqual(await tx((c) => readHistory(c, lease.profile, history[0])), [])
  console.log(
    'TEST-017 overlapping batches, profile isolation, lost acknowledgment replay and distinct counts passed'
  )
}
