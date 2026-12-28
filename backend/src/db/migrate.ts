import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Client } from 'pg'
import { parseEnv } from '../config/env.ts'

// Immutable 001 from 337d830, including the original Windows checkout.
// Never extend this exception to later SQL or rewrite an existing ledger row.
const firstDigest = '995005d3d5db8e2c0273f80cd26f4a80ab9caafdc6b786daeaa2eed88931726e'
const initialDigests = new Set([
  firstDigest,
  'c66ea306fa5fd5be70536e27590ab2523dcfa006e11969212de3e3f6460819f5'
])

// Run from the backend workspace. The approved first SQL file owns ledger DDL.
async function apply() {
  const env = parseEnv(process.env)
  const dir = resolve('migrations')
  const entries = (await readdir(dir, { withFileTypes: true })).filter((entry) =>
    entry.name.endsWith('.sql')
  )
  if (entries.some((entry) => !entry.isFile())) throw Error('Invalid migration type')
  const files = entries.map((entry) => entry.name).sort()
  if (
    files[0] !== '001_schema_migrations.sql' ||
    files.some((name, i) => !/^\d{3}_[a-z_]+\.sql$/.test(name) || Number(name.slice(0, 3)) !== i + 1)
  ) {
    throw Error('Invalid migration sequence')
  }
  const db = new Client({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 2000,
    statement_timeout: 5000
  })
  await db.connect()
  try {
    await db.query('BEGIN')
    await db.query("SET LOCAL lock_timeout = '2s'")
    await db.query('SELECT pg_advisory_xact_lock(41001)')
    const table = await db.query("SELECT to_regclass('public.schema_migrations') AS name")
    const applied = table.rows[0].name
      ? (await db.query('SELECT filename, checksum FROM public.schema_migrations ORDER BY filename'))
          .rows
      : []
    if (applied.length > files.length) throw Error('Missing migration')
    for (const [i, name] of files.entries()) {
      const bytes = await readFile(resolve(dir, name))
      const digest = createHash('sha256').update(bytes).digest('hex')
      if (i === 0 && !initialDigests.has(digest)) throw Error('Unexpected initial migration')
      if (i < applied.length) {
        const row = applied[i]
        const matches = i === 0 ? initialDigests.has(row.checksum) : row.checksum === digest
        if (row.filename !== name || !matches) throw Error('Migration drift')
        continue
      }
      const sql = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      if (!sql.trim()) throw Error('Empty migration')
      await db.query(sql)
      await db.query('INSERT INTO public.schema_migrations(filename,checksum) VALUES ($1,$2)', [
        name,
        i === 0 ? firstDigest : digest
      ])
    }
    await db.query('COMMIT')
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    await db.end()
  }
}

apply().catch((error: unknown) => {
  if (error instanceof Error && 'code' in error && error.code === '55P03') {
    console.error('Migration lock unavailable.')
    process.exitCode = 1
    return
  }
  console.error(
    'Migration failed. Check approved SQL files, local configuration and database availability.'
  )
  process.exitCode = 1
})
