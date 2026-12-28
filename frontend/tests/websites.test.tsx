// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { websiteSource } from '@job/shared'
import { WebsitesPage } from '../src/websites/WebsitesPage'
import { OwnerWorkspace } from '../src/OwnerWorkspace'
import { websiteRequest, currentSession, signOut, AccessError } from '../src/services/api'

vi.mock('../src/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/api')>()),
  websiteRequest: vi.fn(),
  currentSession: vi.fn(),
  signOut: vi.fn(),
  checkHealth: vi.fn(async () => 'ok'),
  checkSystem: vi.fn(async () => null)
}))
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.restoreAllMocks()
})
const request = vi.mocked(websiteRequest)
const evidence = { verificationStatus: 'PENDING', verificationEvidence: null, verifiedAt: null }
const source = websiteSource.parse({
  ...evidence,
  id: crypto.randomUUID(),
  name: 'Demo',
  key: 'demo',
  sortOrder: 1,
  enabled: false,
  archivedAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  version: 1,
  searchDomains: [
    {
      ...evidence,
      id: crypto.randomUUID(),
      searchPrefix: 'example.com/jobs',
      enabled: true,
      sortOrder: 0
    }
  ],
  allowedUrlScopes: [
    { id: crypto.randomUUID(), hostname: 'example.com', pathPrefix: '/jobs', allowSubdomains: false }
  ],
  maxPages: null,
  maxQueries: null,
  jobUrlPatterns: ['/jobs/[0-9]+'],
  excludeUrlPatterns: [],
  preservedQueryParams: [],
  removableQueryParams: [],
  eligible: false
})
const page = {
  items: [source],
  revision: '7',
  setup: { state: 'empty', eligibleCount: 0 },
  nextCursor: 'cursor_1'
}
const detail = { revision: '7', source, review: null }
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
function mount(owner = false) {
  const client = new QueryClient()
  const saved = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/websites']}>
        {owner ? <OwnerWorkspace /> : <WebsitesPage csrf="fixture" onSaved={saved} />}
      </MemoryRouter>
    </QueryClientProvider>
  )
  return { client, saved }
}
test('TEST-021 failed setup is not healthy zero, filtering resets pagination', async () => {
  request
    .mockRejectedValueOnce(new Error('hidden cause'))
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({ ...page, nextCursor: null })
    .mockResolvedValueOnce({ ...page, items: [] })
  mount()
  expect(screen.getByText(/Loading websites/)).toBeTruthy()
  await screen.findByText(/Websites unavailable/)
  expect(screen.queryByText(/No eligible/)).toBeNull()
  expect(screen.queryByText(/hidden cause/)).toBeNull()
  click('Reload websites')
  await screen.findByText(/No eligible/)
  click('Next')
  await screen.findByText('Page 2')
  expect(request.mock.calls[2][2]).toContain('cursor=cursor_1')
  fireEvent.change(screen.getByLabelText('Search websites'), { target: { value: 'nothing' } })
  click('Apply filters')
  await screen.findByText('No websites match these filters.')
  expect(request.mock.calls[3][2]).toContain('q=nothing')
  expect(request.mock.calls[3][2]).not.toContain('cursor=')
})
test('TEST-021 stale edits require explicit reapplication, matching proof and a separate save', async () => {
  request
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce(detail)
    .mockRejectedValueOnce(new AccessError(409, '', 'STALE_REVISION'))
    .mockResolvedValueOnce({
      ...detail,
      revision: '8',
      source: { ...source, version: 2, name: 'New value' }
    })
    .mockResolvedValueOnce(detail)
    .mockResolvedValueOnce({ ...page, revision: '9' })
  const { saved } = mount()
  await screen.findByText('Demo')
  click('Edit')
  const input = await screen.findByLabelText('Website name')
  fireEvent.change(input, { target: { value: 'Keep draft' } })
  click('Save changes')
  await screen.findByText(/Settings changed/)
  click('Reload for comparison')
  await screen.findByText(/New value/)
  click('Reapply my draft to this revision')
  expect(request).toHaveBeenCalledTimes(4)
  expect((input as HTMLInputElement).value).toBe('Keep draft')
  click('Save changes')
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
  expect(request.mock.calls[4][3]).toMatchObject({
    csrf: 'fixture',
    method: 'patch',
    data: {
      expectedRevision: '8',
      expectedVersion: 2,
      changes: { name: 'Keep draft', allowedUrlScopes: source.allowedUrlScopes }
    }
  })
  await screen.findByText('Demo')
  expect(request).toHaveBeenCalledTimes(6)
})
test('TEST-021 decline zero warning, never replay or expose an uncertain result', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  request
    .mockResolvedValueOnce({
      ...page,
      items: [{ ...source, enabled: true, eligible: true }],
      setup: { state: 'ready', eligibleCount: 1 }
    })
    .mockRejectedValueOnce(new AccessError(409, '', 'CONFIRM_ZERO'))
    .mockRejectedValueOnce(new AccessError(503, 'private failure'))
  const { saved } = mount()
  await screen.findByText('Demo')
  click('Disable')
  await waitFor(() => expect(confirm).toHaveBeenCalledOnce())
  expect(request).toHaveBeenCalledTimes(2)
  click('Disable')
  await screen.findByText(/Could not confirm/)
  expect(saved).not.toHaveBeenCalled()
  expect(request).toHaveBeenCalledTimes(3)
  expect(screen.queryByText(/private failure/)).toBeNull()
})
test('TEST-021 replacement clears unsaved private fields and cached pages', async () => {
  const expiresAt = Date.now() + 60000
  vi.mocked(currentSession)
    .mockResolvedValueOnce({ csrfToken: 'first', expiresAt })
    .mockResolvedValueOnce({ csrfToken: 'second', expiresAt })
  request.mockResolvedValueOnce(page).mockResolvedValueOnce({ ...page, items: [] })
  const { client } = mount(true)
  await screen.findByText('Demo')
  click('Add website')
  fireEvent.change(screen.getByLabelText('Example URLs'), { target: { value: 'private draft' } })
  act(() => {
    window.dispatchEvent(new Event('focus'))
  })
  await screen.findByText(/No websites yet/)
  expect(screen.queryByDisplayValue('private draft')).toBeNull()
  expect(client.getQueriesData({ queryKey: ['websites'] })).toHaveLength(1)
})
test('TEST-021 removing a matching scope clears the verdict until the new rules are tested', async () => {
  const scopes = [
    ...source.allowedUrlScopes,
    { ...source.allowedUrlScopes[0], id: crypto.randomUUID(), pathPrefix: '/careers' }
  ]
  const check = (reason: string) => ({ examples: [{ index: 0, reason }], compatibility: 'NO_PROVIDER' })
  request
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({ ...detail, source: { ...source, allowedUrlScopes: scopes } })
    .mockResolvedValueOnce(check('ACCEPTED'))
    .mockResolvedValueOnce(check('SCOPE'))
  mount()
  await screen.findByText('Demo')
  click('Edit')
  fireEvent.change(await screen.findByLabelText('Example URLs'), {
    target: { value: 'https://example.com/jobs/41' }
  })
  click('Test URLs')
  await screen.findByText(/Example 1 · ACCEPTED/)
  click('Remove scope 1')
  expect(screen.queryByText(/Example 1 · ACCEPTED/)).toBeNull()
  click('Test URLs')
  await screen.findByText(/Example 1 · SCOPE/)
  expect(request.mock.calls[3][3]?.data).toMatchObject({ draft: { allowedUrlScopes: [scopes[1]] } })
  click('Add prefix')
  expect(screen.queryByText(/Example 1 · SCOPE/)).toBeNull()
})
test('TEST-021 duplicate writes are blocked, logout aborts and discards late completions', async () => {
  vi.mocked(currentSession).mockResolvedValue({ csrfToken: 'fixture', expiresAt: Date.now() + 60000 })
  vi.mocked(signOut).mockResolvedValue(undefined)
  let complete!: (value: typeof detail) => void
  const pending = new Promise<typeof detail>((resolve) => {
    complete = resolve
  })
  request.mockResolvedValueOnce(page).mockReturnValueOnce(pending)
  const { client } = mount(true)
  await screen.findByText('Demo')
  click('Enable')
  click('Enable')
  expect(request).toHaveBeenCalledTimes(2)
  const signal = request.mock.calls[1][1]
  click('Sign out')
  await screen.findByText('Signed out.')
  expect(signal.aborted).toBe(true)
  await act(async () => {
    complete(detail)
    await pending
  })
  expect(client.getQueriesData({ queryKey: ['websites'] })).toHaveLength(0)
  expect(screen.queryByText(/Website saved/)).toBeNull()
  expect(request).toHaveBeenCalledTimes(2)
})
