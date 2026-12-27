import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  websitePage,
  websiteResult,
  validationResult,
  websiteFilters,
  type WebsiteResult,
  type WebsiteDraft
} from '@job/shared'
import { AccessError, websiteRequest } from '../services/api'

export type Action = { path: string; method: 'post' | 'patch' | 'delete'; data: Record<string, unknown> }
export type Editor = { revision: string; detail?: WebsiteResult; review?: boolean }
export type Checks = typeof validationResult._output

export function useWebsites(csrf: string, onSaved: () => void) {
  const client = useQueryClient()
  const [scope] = useState(() => crypto.randomUUID())
  const [version, bump] = useState(0)
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [pages, setPages] = useState<string[]>([])
  const [editor, setEditor] = useState<Editor>()
  const [conflict, setConflict] = useState(false)
  const [latest, setLatest] = useState<Editor>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  const prefix = ['websites', scope]
  const cursor = pages.at(-1)
  const query = useQuery({
    queryKey: [...prefix, version, filters, cursor],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => {
      const params = websiteFilters.parse({ ...filters, limit: '10', cursor })
      const search = new URLSearchParams()
      for (const [k, v] of Object.entries(params)) if (v !== undefined) search.set(k, v)
      return websiteRequest(websitePage, signal, '?' + search)
    }
  })
  useEffect(
    () => () => {
      request.current?.abort()
    },
    []
  )
  function reset() {
    setEditor(undefined)
    setLatest(undefined)
    setConflict(false)
    setError('')
  }
  function refresh() {
    reset()
    void client.cancelQueries({ queryKey: prefix })
    client.removeQueries({ queryKey: prefix })
    setPages([])
    if (editor) setFilters({})
    bump((v) => v + 1)
  }
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return
    const control = new AbortController()
    request.current = control
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await work(control.signal)
    } catch (e) {
      if (control.signal.aborted) return
      const issue = e instanceof AccessError ? e : undefined
      if (issue?.code === 'STALE_REVISION') {
        setConflict(true)
        setError('Settings changed in another session. Reload before saving again.')
      } else
        setError(
          issue?.code === 'DUPLICATE'
            ? 'That key or prefix is already in use.'
            : issue?.status === 400
              ? 'Check the source fields, URL rules and limits.'
              : issue?.status === 413
                ? 'The request is too large. Shorten the fields or examples.'
                : issue?.status === 429
                  ? 'Too many requests. Please wait before retrying.'
                  : issue?.status === 403
                    ? 'Access denied or evidence expired. Reload and review the source.'
                    : 'Could not confirm the result. Reload and check before retrying.'
        )
    } finally {
      if (!control.signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }
  const read = (id: string, signal: AbortSignal) => websiteRequest(websiteResult, signal, '/' + id)
  function open(id: string, review = false) {
    return run(async (signal) => {
      const detail = await read(id, signal)
      if (!signal.aborted) setEditor({ revision: detail.revision, detail, review })
    })
  }
  function compare() {
    return run(async (signal) => {
      const detail = editor?.detail ? await read(editor.detail.source.id, signal) : undefined
      const revision =
        detail?.revision ?? (await websiteRequest(websitePage, signal, '?limit=1')).revision
      if (!signal.aborted) setLatest({ revision, detail })
    })
  }
  function validate(draft: WebsiteDraft, examples: string[], apply: (checks: Checks) => void) {
    return run(async (signal) => {
      const data = await websiteRequest(validationResult, signal, '/validate', {
        csrf,
        method: 'post',
        data: { draft, examples }
      })
      if (!signal.aborted) apply(data)
    })
  }
  function save(action: Action) {
    return run(async (signal) => {
      const write = (data: Action['data']) =>
        websiteRequest(websiteResult, signal, action.path, { method: action.method, csrf, data })
      try {
        await write(action.data)
      } catch (e) {
        if (signal.aborted || !(e instanceof AccessError) || e.code !== 'CONFIRM_ZERO') throw e
        if (!window.confirm('This will leave no eligible websites. Continue?')) return
        await write({ ...action.data, confirmZero: true })
      }
      if (signal.aborted) return
      refresh()
      setNotice('Website saved. Changes apply to new runs only.')
      onSaved()
    })
  }
  return {
    query,
    filters,
    pages,
    editor,
    busy,
    notice,
    error,
    conflict,
    latest,
    open,
    save,
    validate,
    compare,
    refresh,
    begin: (revision: string) => {
      reset()
      setNotice('')
      setEditor({ revision })
    },
    reapply: () => {
      if (latest) {
        reset()
        setEditor(latest)
      }
    },
    filter: (next: Record<string, string>) => {
      setPages([])
      setFilters(next)
      setNotice('')
      setError('')
    },
    previous: () => setPages((p) => p.slice(0, -1)),
    next: (value: string) => setPages((p) => [...p, value])
  }
}
