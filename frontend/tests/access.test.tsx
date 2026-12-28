// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { OwnerWorkspace } from '../src/OwnerWorkspace'
import { currentSession, signIn, signOut } from '../src/services/api'

vi.mock('../src/services/api', () => ({
  currentSession: vi.fn(), signIn: vi.fn(), signOut: vi.fn(),
  checkHealth: vi.fn(async () => 'ok'),
  AccessError: class extends Error {}
}))

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals() })

function mount() {
  const client = new QueryClient()
  render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/settings']}><OwnerWorkspace /></MemoryRouter>
  </QueryClientProvider>)
  return client
}

test('TEST-014 direct private route is gated, restored on login and cleared on logout', async () => {
  // Use jsdom Web Storage instead of Node's optional file-backed globals.
  const frame=document.body.appendChild(document.createElement('iframe'))
  vi.stubGlobal('localStorage',frame.contentWindow!.localStorage)
  vi.stubGlobal('sessionStorage',frame.contentWindow!.sessionStorage)
  frame.remove()
  vi.mocked(currentSession).mockRejectedValueOnce(new Error('unavailable'))
  vi.mocked(signIn).mockResolvedValueOnce({csrfToken:'fixture',expiresAt:Date.now()+60000})
  vi.mocked(signOut).mockResolvedValueOnce(undefined)
  const client=mount()
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
  const field=screen.getByLabelText('Owner passcode') as HTMLInputElement
  await waitFor(()=>expect(field.disabled).toBe(false))
  fireEvent.change(field,{target:{value:'synthetic-test-only'}})
  fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
  await screen.findByRole('heading',{name:'Settings'})
  expect(field.value).toBe('')
  expect(localStorage.length).toBe(0)
  expect(sessionStorage.length).toBe(0)
  client.setQueryData(['private'],'fixture')
  fireEvent.click(screen.getByRole('button',{name:'Sign out'}))
  await screen.findByText('Signed out.')
  expect(signOut).toHaveBeenCalledWith('fixture')
  expect(client.getQueryData(['private'])).toBeUndefined()
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
})

test('unauthorized response immediately hides private pages',async()=>{
  vi.mocked(currentSession).mockResolvedValueOnce({csrfToken:'fixture',expiresAt:Date.now()+60000})
  mount()
  await screen.findByRole('heading',{name:'Settings'})
  act(()=>{window.dispatchEvent(new Event('jf:unauthorized'))})
  expect(screen.getByText('Your session ended. Sign in again.')).toBeTruthy()
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
})

test('cached navigation conceals private content while revalidation is pending',async()=>{
  vi.mocked(currentSession).mockResolvedValueOnce({csrfToken:'fixture',expiresAt:Date.now()+60000})
  mount()
  await screen.findByRole('heading',{name:'Settings'})
  let reject!: (reason:Error)=>void
  const delayed=new Promise<never>((_,fail)=>{reject=fail})
  vi.mocked(currentSession).mockReturnValueOnce(delayed)
  act(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))})
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
  act(()=>{window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))})
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
  await act(async()=>{reject(new Error('revoked'))})
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
})

test('restoration during login rechecks the server when the submission settles',async()=>{
  const data={csrfToken:'fixture',expiresAt:Date.now()+60000}
  vi.mocked(currentSession).mockRejectedValueOnce(new Error('anonymous')).mockResolvedValueOnce(data)
  let complete!: (value:typeof data)=>void
  vi.mocked(signIn).mockReturnValueOnce(new Promise(resolve=>{complete=resolve}))
  mount()
  await screen.findByRole('button',{name:'Sign in'})
  fireEvent.change(screen.getByLabelText('Owner passcode'),{target:{value:'synthetic-test-only'}})
  fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
  act(()=>{window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))})
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
  await act(async()=>{complete(data)})
  await screen.findByRole('heading',{name:'Settings'})
  expect(currentSession).toHaveBeenCalledTimes(2)
})

test('failed logout stays locked across restoration until explicit sign-in',async()=>{
  vi.mocked(currentSession).mockResolvedValueOnce({csrfToken:'fixture',expiresAt:Date.now()+60000})
  let reject!: (reason:Error)=>void
  vi.mocked(signOut).mockReturnValueOnce(new Promise((_,fail)=>{reject=fail}))
  mount()
  await screen.findByRole('heading',{name:'Settings'})
  fireEvent.click(screen.getByRole('button',{name:/sign out/i}))
  const restore=()=>act(()=>{window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))})
  restore()
  await act(async()=>{reject(new Error('offline'))})
  expect(screen.getByText(/could not be confirmed/)).toBeTruthy()
  restore()
  expect(currentSession).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
})

test('BLK-013 failed logout and rejected login cannot restore a surviving session',async()=>{
  const session={csrfToken:'fixture',expiresAt:Date.now()+60000}
  vi.mocked(currentSession).mockResolvedValue(session)
  vi.mocked(signOut).mockRejectedValueOnce(new Error('offline'))
  vi.mocked(signIn).mockRejectedValueOnce(new Error('rejected')).mockResolvedValueOnce(session)
  mount()
  await screen.findByRole('heading',{name:'Settings'})
  fireEvent.click(screen.getByRole('button',{name:/sign out/i}))
  await screen.findByText(/could not be confirmed/)
  const submit=()=>{
    fireEvent.change(screen.getByLabelText('Owner passcode'),{target:{value:'synthetic-test-only'}})
    fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
  }
  submit()
  await screen.findByText(/Unable to sign in/)
  await act(async()=>{window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))})
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
  expect(currentSession).toHaveBeenCalledTimes(1)
  submit()
  await screen.findByRole('heading',{name:'Settings'})
})

test('absolute expiry locks an open page',async()=>{
  vi.mocked(currentSession).mockResolvedValueOnce({csrfToken:'fixture', expiresAt:Date.now()+450})
  mount()
  await screen.findByRole('heading',{name:'Settings'})
  await screen.findByText('Your session expired. Sign in again.')
  expect(screen.queryByRole('heading',{name:'Settings'})).toBeNull()
})
