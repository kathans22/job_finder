import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { flushSync } from 'react-dom'
import { App } from './App'
import { AccessError, currentSession, signIn, signOut } from './services/api'

type Session = Awaited<ReturnType<typeof currentSession>>

export function OwnerWorkspace() {
  const client = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const revision = useRef(0)
  const active = useRef(false)
  const currentProof = useRef<string | null>(null)
  const [generation, setGeneration] = useState(0)
  const working = useRef(false)
  const requireLogin = useRef(false)
  const resume = useRef<(() => void) | null>(null)
  function finish() {
    working.current = false
    const retry = resume.current
    resume.current = null
    retry?.()
  }

  const lock = useCallback(
    (notice: string) => {
      revision.current++
      active.current = false
      currentProof.current = null
      client.clear()
      setSession(null)
      setBusy(false)
      setMessage(notice)
    },
    [client]
  )

  const unlock = useCallback(
    (next: Session) => {
      if (next.expiresAt <= Date.now()) {
        lock('Your session expired. Sign in again.')
        return
      }
      if (currentProof.current !== next.csrfToken) {
        if (currentProof.current) client.clear()
        currentProof.current = next.csrfToken
        setGeneration((n) => n + 1)
      }
      active.current = true
      setSession(next)
      setMessage('')
      setBusy(false)
    },
    [lock, client]
  )

  useEffect(() => {
    async function refresh() {
      if (working.current) return
      const ticket = ++revision.current
      try {
        const next = await currentSession()
        if (ticket === revision.current) unlock(next)
      } catch (error) {
        if (ticket !== revision.current) return
        lock(
          error instanceof AccessError && error.status === 401
            ? active.current
              ? 'Your session ended. Sign in again.'
              : ''
            : 'Cannot reach the local API. Check that it is running.'
        )
      }
    }
    const unauthorized = () => lock(active.current ? 'Your session ended. Sign in again.' : '')
    const focus = () => {
      if (active.current) void refresh()
    }
    const conceal = () => flushSync(() => lock(''))
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) {
        conceal()
        if (requireLogin.current) return
        setBusy(true)
        if (working.current) resume.current = refresh
        else void refresh()
      }
    }
    window.addEventListener('pagehide', conceal)
    window.addEventListener('jf:unauthorized', unauthorized)
    window.addEventListener('focus', focus)
    window.addEventListener('pageshow', restored)
    void refresh()
    return () => {
      revision.current++
      resume.current = null
      window.removeEventListener('jf:unauthorized', unauthorized)
      window.removeEventListener('focus', focus)
      window.removeEventListener('pageshow', restored)
      window.removeEventListener('pagehide', conceal)
    }
  }, [lock, unlock])

  useEffect(() => {
    if (!session) return
    const timer = window.setTimeout(
      () => lock('Your session expired. Sign in again.'),
      Math.max(0, session.expiresAt - Date.now())
    )
    return () => window.clearTimeout(timer)
  }, [session, lock])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (working.current || busy) return
    const field = event.currentTarget.elements.namedItem('passcode') as HTMLInputElement
    const value = field.value
    field.value = ''
    working.current = true
    const ticket = ++revision.current
    setBusy(true)
    setMessage('')
    try {
      const next = await signIn(value)
      if (ticket === revision.current && next.expiresAt > Date.now()) {
        requireLogin.current = false
        unlock(next)
      } else if (ticket === revision.current) {
        lock('Your session expired. Sign in again.')
      }
    } catch (error) {
      if (ticket !== revision.current) return
      const status = error instanceof AccessError ? error.status : 0
      lock(
        status === 429
          ? 'Too many attempts. Try again in 15 minutes.'
          : status === 401
            ? 'Incorrect passcode. Try again.'
            : 'Unable to sign in. Check the API and try again.'
      )
    } finally {
      finish()
    }
  }

  async function logout() {
    if (!session || working.current) return
    requireLogin.current = true
    resume.current = null
    working.current = true
    lock('')
    setBusy(true)
    try {
      await signOut(session.csrfToken)
      setMessage('Signed out.')
    } catch (error) {
      setMessage(
        error instanceof AccessError && error.status === 401
          ? 'Signed out.'
          : 'Sign-out could not be confirmed. Restart the local API to revoke the session.'
      )
    } finally {
      setBusy(false)
      finish()
    }
  }

  if (session) return <App key={generation} onLogout={logout} csrf={session.csrfToken} />
  return (
    <main className="owner-page">
      <div className="owner-panel">
        <div className="owner-art" aria-hidden="true">
          <div className="brand">
            <span>⌕</span> Job Finder
          </div>
          <svg viewBox="0 0 300 240" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M20 202h260M42 202v-45h51v45M107 202v-85h51v85M172 202V76h51v126" />
            <path d="M37 120Q105 110 155 53L141 54M155 53l-1 14" strokeDasharray="4 4" />
            <circle cx="196" cy="94" r="56" fill="#d4fa88" stroke="#d4fa88" />
            <circle cx="196" cy="94" r="43" stroke="#133e35" />
            <path d="m236 134 39 40" strokeWidth="14" strokeLinecap="round" />
            <path
              d="m178 95 12 12 25-28"
              stroke="#133e35"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <p>Personal workspace</p>
        </div>
        <form className="owner-form" onSubmit={submit}>
          <p className="eyebrow">Job Finder</p>
          <h1>Sign in</h1>
          <label htmlFor="passcode">Owner passcode</label>
          <input
            id="passcode"
            name="passcode"
            type="password"
            required
            maxLength={256}
            autoComplete="current-password"
            disabled={busy}
            aria-describedby="sign-in-feedback"
          />
          <button type="submit" disabled={busy}>
            {busy ? 'Please wait…' : 'Sign in'}
          </button>
          <p id="sign-in-feedback" role="status">
            {message}
          </p>
        </form>
      </div>
    </main>
  )
}
