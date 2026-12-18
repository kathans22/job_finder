// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App } from '../src/App'
import { safeError } from '../src/services/api'
vi.mock('../src/services/api', async importOriginal => ({
  ...await importOriginal<typeof import('../src/services/api')>(), checkHealth: async () => 'ok'
}))
test('TEST-008 all seven destinations and local API state', async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><App /></MemoryRouter></QueryClientProvider>)
  await screen.findByText('API online')
  for(const name of ['Profile','Resume','Websites','Search','History','Settings','Dashboard']) {
    fireEvent.click(screen.getByRole('link',{name}))
    expect(screen.getByRole('heading',{name,level:1})).toBeTruthy()
  }
})
test('only safe errors are displayed', () => {
  expect(safeError({success:false,message:'sensitive',errorCode:'NOT_READY'}).message).toBe('Local services unavailable')
  expect(safeError('sensitive').message).toBe('API unavailable')
})
