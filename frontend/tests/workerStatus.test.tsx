// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://127.0.0.1:15173/"}
import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { WorkerStatus } from '../src/WorkerStatus'

const get = vi.hoisted(() => vi.fn())
vi.mock('axios', async (original) =>
  process.env.JF_UI_FIXTURE
    ? original()
    : {
        default: { create: () => ({ get, interceptors: { response: { use: vi.fn() } } }) }
      }
)
const timestamp = '2026-01-02T10:00:00.000Z'
const ready = {
  api: 'online',
  database: 'ready',
  redis: 'ready',
  worker: 'ready',
  maintenance: 'ready',
  workerHeartbeatAt: timestamp,
  maintenanceHeartbeatAt: timestamp,
  lastReconciledAt: timestamp,
  oldestDueLagMs: null,
  queuedCount: 0,
  degraded: false,
  reasons: []
}
const reply = (data: unknown) => ({ data: { success: true, message: 'System status', data } })
const advance = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  get.mockReset()
})

test('TEST-019 observations show explicit dependencies, time and stale work, then clear on bad data', async () => {
  vi.useFakeTimers()
  get
    .mockResolvedValueOnce(
      reply({
        ...ready,
        worker: 'offline',
        maintenance: 'stale',
        degraded: true,
        queuedCount: 1001,
        oldestDueLagMs: 31000,
        reasons: ['WORKER', 'MAINTENANCE', 'REPAIR', 'OVERDUE', 'ORPHAN']
      })
    )
    .mockResolvedValueOnce(reply(ready))
    .mockResolvedValueOnce(reply({ ...ready, private: 'SYNTHETIC_CANARY' }))
    .mockRejectedValueOnce(Error('SYNTHETIC_CANARY'))
  render(<WorkerStatus />)
  await advance()
  expect(get).toHaveBeenCalledWith('/api/system/status', { signal: expect.any(AbortSignal) })
  expect(screen.getByRole('status').textContent).toContain('Worker offline · Maintenance stale')
  expect(screen.getByText(/1,000\+ queued/).textContent).toContain('31 s')
  expect(screen.getByText(/earlier request/)).toBeTruthy()
  expect(screen.getByText(/Unattended work is unavailable/)).toBeTruthy()
  expect(screen.getByText(/Search providers are not configured/)).toBeTruthy()
  expect(document.querySelector('time')?.dateTime).toBe(timestamp)
  await advance(9999)
  expect(get).toHaveBeenCalledTimes(1)
  await advance(1)
  expect(screen.getByRole('status').textContent).toContain('services ready')
  expect(screen.queryByText(/Unattended/)).toBeNull()
  for (let i = 0; i < 2; i++) {
    await advance(10000)
    expect(screen.getByRole('status').textContent).toContain('status unavailable')
    expect(document.body.textContent).not.toContain('SYNTHETIC_CANARY')
    expect(document.querySelector('time')).toBeNull()
  }
  expect(get).toHaveBeenCalledTimes(4)
})
test('TEST-019 late response cannot cross logout and remount, hung polls never overlap', async () => {
  vi.useFakeTimers()
  let resolveLate!: (value: unknown) => void
  const late = new Promise<unknown>((resolve) => {
    resolveLate = resolve
  })
  get
    .mockReturnValueOnce(late)
    .mockResolvedValueOnce(reply({ ...ready, worker: 'offline', degraded: true, reasons: ['WORKER'] }))
  const view = render(<WorkerStatus />)
  await advance(20000)
  expect(get).toHaveBeenCalledTimes(1)
  const signal = get.mock.calls[0][1].signal
  view.unmount()
  expect(signal.aborted).toBe(true)
  render(<WorkerStatus />)
  resolveLate(reply(ready))
  await advance()
  expect(screen.getByRole('status').textContent).toContain('Worker offline')
  expect(screen.queryByText(/services ready/)).toBeNull()
})
test('TEST-019 hide clears success and suspends polling, restore takes a fresh sample', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  get
    .mockResolvedValueOnce(reply(ready))
    .mockResolvedValueOnce(
      reply({ ...ready, maintenance: 'offline', degraded: true, reasons: ['MAINTENANCE'] })
    )
  render(<WorkerStatus />)
  await advance()
  expect(screen.getByText(/services ready/)).toBeTruthy()
  hidden.mockReturnValue(true)
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await advance(20000)
  expect(get).toHaveBeenCalledTimes(1)
  expect(document.querySelector('time')).toBeNull()
  hidden.mockReturnValue(false)
  act(() => {
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await advance()
  expect(screen.getByRole('status').textContent).toContain('Maintenance offline')
})

// Only the disposable API harness supplies this per-process random login.
if (process.env.JF_UI_FIXTURE) {
  test('TEST-019 isolated owner workspace', async () => {
    expect(import.meta.env.VITE_API_URL).toBe('http://127.0.0.1:13001')
    expect(location.origin).toBe('http://127.0.0.1:15173')
    const { OwnerWorkspace } = await import('../src/OwnerWorkspace')
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
    const { MemoryRouter } = await import('react-router')
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <OwnerWorkspace />
        </MemoryRouter>
      </QueryClientProvider>
    )
    const field = screen.getByLabelText('Owner passcode') as HTMLInputElement
    await waitFor(() => expect(field.disabled).toBe(false), { timeout: 5000 })
    fireEvent.change(field, { target: { value: process.env.JF_UI_FIXTURE } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByText(/Worker offline · Maintenance offline/, {}, { timeout: 5000 })
    expect(screen.getByText(/Database ready · Redis ready/)).toBeTruthy()
    expect(screen.getByText(/Unattended work is unavailable/)).toBeTruthy()
    expect(
      client
        .getQueryCache()
        .getAll()
        .every((q) => q.queryKey[0] === 'health')
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await screen.findByText('Signed out.', {}, { timeout: 5000 })
    expect(screen.queryByText(/Worker offline/)).toBeNull()
    expect(client.getQueryCache().getAll()).toHaveLength(0)
    console.log('WORKSPACE_OBSERVED')
  }, 20000)
}
