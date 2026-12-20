import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Client } from 'pg'
import { parseEnv } from '../config/env.ts'

// Run from the backend workspace. The approved first SQL file owns ledger DDL.
async function apply() {
  const env = parseEnv(process.env)
  const dir = resolve('migrations')
  const files = (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort()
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
    await db.query('SELECT pg_advisory_xact_lock(41001)')
    const table = await db.query("SELECT to_regclass('public.schema_migrations') AS name")
    const applied = table.rows[0].name
      ? (await db.query('SELECT filename, checksum FROM public.schema_migrations ORDER BY filename'))
          .rows
      : []
    if (applied.length > files.length) throw Error('Missing migration')
    for (const [i, name] of files.entries()) {
      const sql = await readFile(resolve(dir, name), 'utf8')
      const digest = createHash('sha256').update(sql).digest('hex')
      if (i < applied.length) {
        if (applied[i].filename !== name || applied[i].checksum !== digest)
          throw Error('Migration drift')
        continue
      }
      await db.query(sql)
      await db.query('INSERT INTO public.schema_migrations(filename,checksum) VALUES ($1,$2)', [
        name,
        digest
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

apply().catch(() => {
  console.error(
    'Migration failed. Check approved SQL files, local configuration and database availability.'
  )
  process.exitCode = 1
})
