import { expect, it, vi } from 'vitest'
import type { Pool } from 'pg'
import { transaction } from '../src/db/transaction.ts'
import { failure } from '../src/db/errors.ts'

function harness(fault = '') {
  const release = vi.fn()
  const query = vi.fn(async (command: string) => {
    if (command === fault) throw new Error('synthetic-canary')
    return { command }
  })
  const connect = vi.fn(async () => ({ release, query }))
  return { pool: { connect } as unknown as Pool, connect, query, release }
}

it('only retries aborted idempotent work and always releases', async () => {
  for (const code of ['40001', '40P01']) {
    const h = harness()
    const work = vi.fn().mockRejectedValue({ code })
    await expect(transaction(h.pool, work, true)).rejects.toMatchObject({ reason: 'UNAVAILABLE' })
    expect(h.release).toHaveBeenCalledTimes(3)
    expect(h.query.mock.calls.filter(([q]) => q === 'ROLLBACK')).toHaveLength(3)
    await expect(transaction(h.pool, work)).rejects.toMatchObject({ reason: 'UNAVAILABLE' })
    expect(h.release).toHaveBeenCalledTimes(4)
  }
})
it('discards a failed rollback and hides diagnostics', async () => {
  const h = harness('ROLLBACK')
  await expect(
    transaction(h.pool, async () => {
      throw { code: '23505', detail: 'synthetic-canary' }
    })
  ).rejects.toMatchObject({ reason: 'CONFLICT', message: 'CONFLICT' })
  expect(h.release).toHaveBeenCalledWith(true)
})
it('never replays an ambiguous commit', async () => {
  const h = harness('COMMIT')
  const work = vi.fn().mockResolvedValue(1)
  await expect(transaction(h.pool, work, true)).rejects.toMatchObject({ reason: 'UNKNOWN_COMMIT' })
  expect(work).toHaveBeenCalledTimes(1)
  expect(h.release).toHaveBeenCalledWith(true)
})
it('maps expected failures without carrying parameters or causes', () => {
  for (const [code, reason] of Object.entries({
    '23503': 'INVALID',
    '23514': 'INVALID',
    '42501': 'DENIED',
    '55P03': 'UNAVAILABLE',
    '57014': 'UNAVAILABLE',
    JF001: 'STALE',
    JF002: 'CAPACITY'
  })) {
    const e = failure({ code, query: 'synthetic-canary', detail: 'synthetic-canary' }, false)
    expect(e.reason).toBe(reason)
    expect(JSON.stringify(e) + e.stack).not.toContain('synthetic-canary')
  }
})
