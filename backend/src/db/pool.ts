import { Pool, type PoolClient } from 'pg'

const broken = new WeakSet<PoolClient>()
export function damaged(client: PoolClient) {
  return broken.has(client)
}

export function databasePool(database: string) {
  if (new URL(database).username !== 'job_runtime') throw new Error('Restricted database login required')
  const pool = new Pool({
    connectionString: database,
    max: 4,
    connectionTimeoutMillis: 2000,
    statement_timeout: 2000,
    query_timeout: 2200,
    idleTimeoutMillis: 10000
  })
  // Idle errors reach the pool, but a socket can also fail during checkout or release.
  pool.on('connect', (client) =>
    client.on('error', () => {
      broken.add(client)
    })
  )
  pool.on('error', () => console.warn('Database connection lost'))
  return pool
}
