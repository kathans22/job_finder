import type { Pool, PoolClient } from 'pg'
import { damaged } from './pool.ts'
import { failure, RepositoryError, sqlState } from './errors.ts'

export type Client = Pick<PoolClient, 'query'>

// The caller owns the operation identity. Only a known abort can be retried.
export async function transaction<T>(
  pool: Pool,
  work: (client: Client) => Promise<T>,
  idempotent = false
): Promise<T> {
  const deadline = performance.now() + 4200
  for (let attempt = 0; ; attempt++) {
    let client: PoolClient | undefined
    let drop = false
    let committing = false
    try {
      client = await pool.connect()
      const remaining = Math.min(2000, Math.floor(deadline - performance.now()))
      if (remaining < 1) throw new RepositoryError('UNAVAILABLE')
      await client.query('BEGIN')
      await client.query(
        "SELECT set_config('transaction_timeout',$1,true),set_config('lock_timeout',$2,true)",
        [remaining + 'ms', Math.min(1000, remaining) + 'ms']
      )
      const value = await work(client)
      if (performance.now() >= deadline) throw new RepositoryError('UNAVAILABLE')
      committing = true
      const result = await client.query('COMMIT')
      if (result.command !== 'COMMIT') throw new RepositoryError('UNAVAILABLE')
      return value
    } catch (error) {
      const code = sqlState(error)
      const aborted = code === '40001' || code === '40P01'
      drop = !code || code.startsWith('08') || code.startsWith('57') || (committing && !aborted)
      if (client && !committing && !damaged(client)) {
        try {
          await client.query('ROLLBACK')
        } catch {
          drop = true
        }
      }
      if (!idempotent || !aborted || drop || attempt >= 2 || deadline - performance.now() < 2001)
        throw failure(error, committing)
    } finally {
      if (client) client.release(drop || damaged(client))
    }
  }
}

export async function scalar<T>(client: Client, sql: string, args: unknown[] = []): Promise<T> {
  const result = await client.query<{ value: T }>(sql, args)
  if (result.rows.length !== 1) throw new RepositoryError('UNAVAILABLE')
  return result.rows[0].value
}
