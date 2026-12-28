// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App } from '../src/App'
import { checkHealth, safeError } from '../src/services/api'

vi.mock('../src/services/api', async original => ({
  ...await original<typeof import('../src/services/api')>(),
  checkHealth: vi.fn()
}))

test('TEST-012 error masks never display a provider canary', async () => {
  const marker = 'JF_SYNTHETIC_CANARY_012'
  const failure = safeError({ success: false, errorCode: 'NOT_READY', message: marker })
  expect(failure.message).toBe('Local services unavailable')
  vi.mocked(checkHealth).mockRejectedValueOnce(new Error(marker))
  const client = new QueryClient()
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter><App /></MemoryRouter>
    </QueryClientProvider>
  )
  try {
    await screen.findByText('API offline · Retry')
    expect(view.container.innerHTML).not.toContain(marker)
    expect(checkHealth).toHaveBeenCalledTimes(1)
  } finally {
    view.unmount()
    client.clear()
  }
})
