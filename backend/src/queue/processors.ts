import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import type { Job } from 'bullmq'
import type { Pool } from 'pg'
import { transaction } from '../db/transaction.ts'
import { claimAction, late, transition } from '../repositories/dispatch.ts'
import { delivery, type Lane, type Lease } from './contracts.ts'

function protect(key: Buffer, context: string, value: string) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(Buffer.from(context))
  return Buffer.concat([nonce, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()])
}

function recover(key: Buffer, a: Lease) {
  const raw = Buffer.from(a.native ?? '', 'hex')
  const cipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
  cipher.setAAD(Buffer.from(a.context))
  cipher.setAuthTag(raw.subarray(-16))
  return Buffer.concat([cipher.update(raw.subarray(12, -16)), cipher.final()]).toString()
}

// Only the isolated test harness can observe these process boundaries.
export type Observer = (
  event: 'submitted' | 'stored' | 'recovered' | 'claimed',
  action: Lease['action'],
  value?: string
) => Promise<void>
export function processor(
  lane: Lane,
  pool: Pool,
  control: Pool,
  w: string,
  key: Buffer,
  validate: () => Promise<void>,
  signal: AbortSignal,
  inspect?: Observer
) {
  return async (job: Job) => {
    const t = delivery(lane, job.name, job.id, job.data)
    if (!t || signal.aborted) return
    await validate()
    const a = await transaction(pool, (c) => claimAction(c, w, lane, t))
    if (!a) return
    const abort = new AbortController()
    const active = AbortSignal.any([abort.signal, signal])
    let renewing = false
    const timer = setInterval(() => {
      if (renewing || active.aborted) return
      renewing = true
      void transaction(control, (c) => transition(c, w, a, 'beat'))
        .catch(() => abort.abort())
        .finally(() => {
          renewing = false
        })
    }, 10000)
    let receipt: Buffer | undefined
    try {
      await inspect?.('claimed', a.action)
      active.throwIfAborted()
      if (a.action === 'SUBMIT') {
        await transaction(pool, (c) => transition(c, w, a, 'dispatch'))
        active.throwIfAborted()
        // The synthetic operation has no network transport.
        const value = randomUUID()
        receipt = protect(key, a.context, value)
        await inspect?.('submitted', a.action, value)
      }
      if (a.action === 'POLL' || a.action === 'FETCH') {
        let value: string
        try {
          value = recover(key, a)
        } catch {
          await transaction(pool, (c) => transition(c, w, a, 'fail'))
          return
        }
        await inspect?.('recovered', a.action, value)
      }
      active.throwIfAborted()
      await transaction(pool, (c) => transition(c, w, a, 'finish', receipt))
      await inspect?.('stored', a.action)
    } catch {
      // Unknown outcomes are resolved only from durable state after fencing.
      if (receipt) await transaction(pool, (c) => late(c, w, a, receipt!)).catch(() => false)
      throw Error('Fixture checkpoint interrupted')
    } finally {
      clearInterval(timer)
    }
  }
}
