import { expect, test, vi } from 'vitest'
import { singleProbe } from '../src/services/readiness.ts'

test('stalled dependency is cancelled once and the next check recovers', async () => {
  vi.useFakeTimers()
  try {
    const disconnect = vi.fn()
    const aborted = vi.fn()
    let count = 0
    const check = singleProbe(async signal => {
      if (++count > 1) return true
      signal.addEventListener('abort', aborted)
      return new Promise<boolean>(() => {})
    }, disconnect)
    const first = check()
    expect(check()).toBe(first)
    await vi.advanceTimersByTimeAsync(6500)
    expect(await first).toBe(false)
    expect(aborted).toHaveBeenCalledTimes(1)
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(await check()).toBe(true)
  } finally { vi.useRealTimers() }
})
