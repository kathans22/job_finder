import type { Queue } from 'bullmq'
import type { Pool } from 'pg'
import { transaction } from '../db/transaction.ts'
import { ack, listDue } from '../repositories/dispatch.ts'
import { identity, type Lane, type Ticket } from './contracts.ts'

// A completed job retained in Redis cannot deliver a still-open SQL intent.
async function repair(q: Queue, t: Ticket) {
  const jobId = identity(t.logical, t.generation)
  const existing = await q.getJob(jobId)
  if (existing) {
    const state = await existing.getState()
    if (
      state === 'completed' ||
      state === 'failed' ||
      state === 'unknown' ||
      existing.name !== 'v1-' + t.action ||
      existing.data?.id !== t.id ||
      existing.data?.generation !== t.generation ||
      (state === 'active' && Date.now() - (existing.processedOn ?? existing.timestamp) > 60000)
    )
      return true
  } else {
    await q.add('v1-' + t.action, { id: t.id, generation: t.generation }, { jobId, delay: t.delay })
  }
  return false
}

export function laneDispatcher(pool: Pool, w: string, lane: Lane, q: Queue) {
  let paused = false
  let healthy = 0
  return async () => {
    for (let page = 0; page < 2; page++) {
      const depth = await q.getJobCounts('waiting', 'active', 'delayed', 'prioritized')
      const pending = Object.values(depth).reduce((sum, n) => sum + n, 0)
      const bulk = lane === 'search'
      const wait = performance.now()
      const client = await pool.connect()
      client.release()
      const delay = performance.now() - wait
      const pressure = process.memoryUsage().rss > 384 * 1024 * 1024
      if (bulk && (pending >= 64 || delay > 500 || pressure)) {
        paused = true
        healthy = 0
      }
      if (paused) {
        healthy = pending < 32 && delay < 250 && !pressure ? healthy + 1 : 0
        if (healthy < 2) return
        paused = false
      }
      const batch = await transaction(pool, (c) => listDue(c, w, lane))
      for (const t of batch.slice(0, Math.max(0, 64 - pending))) {
        const replace = await repair(q, t)
        await transaction(pool, (c) => ack(c, w, t, replace))
      }
      if (batch.length < 16 || pending >= 48) return
    }
  }
}
