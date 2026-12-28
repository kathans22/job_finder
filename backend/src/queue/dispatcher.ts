import type { Pool } from 'pg'
import type { Queue } from 'bullmq'
import { transaction } from '../db/transaction.ts'
import { observe } from '../repositories/dispatch.ts'
import { lanes, type Lane } from './contracts.ts'
import { laneDispatcher } from './recovery.ts'

export function dispatcher(
  control: Pool,
  bulk: Pool,
  maintenance: Pool,
  w: string,
  queues: Map<Lane, Queue>,
  validate: () => Promise<void>
) {
  const sweep = lanes.map((lane) =>
    laneDispatcher(lane === 'maintenance' ? maintenance : bulk, w, lane, queues.get(lane)!)
  )
  let current: Promise<void> | undefined
  async function once() {
    await validate()
    // Maintenance uses separate capacity and is always inspected first.
    await transaction(control, (c) => observe(c, w, 'sweep'))
    const results = await Promise.allSettled(sweep.map((run) => run()))
    if (results.some((r) => r.status === 'rejected')) throw Error('Reconciliation incomplete')
    await validate()
    await transaction(control, (c) => observe(c, w, 'complete'))
  }
  return () =>
    (current ??= once().finally(() => {
      current = undefined
    }))
}
