import { useState } from 'react'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { websiteDraft, type WebsiteDraft, type WebsiteSource } from '@job/shared'
import type { Checks, useWebsites } from './useWebsites'

const blankDomain = { searchPrefix: '', enabled: true, sortOrder: 0 }
const blankScope = { hostname: '', pathPrefix: '/', allowSubdomains: false }
const empty: WebsiteDraft = {
  name: '',
  key: '',
  sortOrder: 0,
  searchDomains: [blankDomain],
  allowedUrlScopes: [blankScope],
  maxPages: null,
  maxQueries: null,
  jobUrlPatterns: [],
  excludeUrlPatterns: [],
  preservedQueryParams: [],
  removableQueryParams: []
}
function draft(s: WebsiteSource): WebsiteDraft {
  const {
    name,
    key,
    sortOrder,
    allowedUrlScopes,
    maxPages,
    maxQueries,
    jobUrlPatterns,
    excludeUrlPatterns,
    preservedQueryParams,
    removableQueryParams
  } = s
  return {
    name,
    key,
    sortOrder,
    allowedUrlScopes,
    maxPages,
    maxQueries,
    jobUrlPatterns,
    excludeUrlPatterns,
    preservedQueryParams,
    removableQueryParams,
    searchDomains: s.searchDomains.map(({ id, enabled, sortOrder, searchPrefix }) => ({
      id,
      enabled,
      sortOrder,
      searchPrefix
    }))
  }
}
const lines = (s: string) =>
  s
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean)
const rules = [
  ['jobUrlPatterns', 'Job URL patterns'],
  ['excludeUrlPatterns', 'Exclude patterns'],
  ['preservedQueryParams', 'Keep parameters'],
  ['removableQueryParams', 'Remove tracking parameters']
] as const
const cap = { setValueAs: (x: string) => (x === '' || x == null ? null : Number(x)) }
export function WebsiteForm({ model: m }: { model: ReturnType<typeof useWebsites> }) {
  const editor = m.editor!
  const source = editor.detail?.source
  const {
    register,
    handleSubmit,
    control,
    formState: { errors }
  } = useForm<WebsiteDraft>({
    resolver: zodResolver(websiteDraft),
    defaultValues: source ? draft(source) : empty
  })
  const domains = useFieldArray({ control, name: 'searchDomains', keyName: 'rowKey' })
  const scopes = useFieldArray({ control, name: 'allowedUrlScopes', keyName: 'rowKey' })
  const [examples, setExamples] = useState('')
  const [checks, setChecks] = useState<Checks>()
  const [invalid, setInvalid] = useState('')
  function clearChecks() {
    setChecks(undefined)
    setInvalid('')
  }
  // Field array buttons change the draft without dispatching a DOM change event.
  function changeRows(update: () => void) {
    return () => {
      clearChecks()
      update()
    }
  }
  const save = handleSubmit(({ key, ...changes }) =>
    m.save(
      source
        ? {
            method: 'patch',
            path: '/' + source.id,
            data: { changes, expectedVersion: source.version, expectedRevision: editor.revision }
          }
        : { method: 'post', path: '', data: { ...changes, key, expectedRevision: editor.revision } }
    )
  )
  const validate = handleSubmit((value) => {
    const samples = lines(examples)
    if (!samples.length || samples.length > 5 || samples.some((v) => v.length > 2048)) {
      setInvalid('Enter one to five URLs, each at most 2,048 characters.')
      return
    }
    return m.validate(value, samples, setChecks)
  })
  return (
    <form noValidate autoComplete="off" onChange={clearChecks} onSubmit={save}>
      <h2>{source ? 'Edit website' : 'Add website'}</h2>
      <p>Changes apply to new runs only. New sources start disabled and pending review.</p>
      {m.conflict && (
        <div className="site-note">
          {m.latest ? (
            <>
              <h3>Latest saved settings</h3>
              {m.latest.detail ? (
                <pre>{JSON.stringify(draft(m.latest.detail.source), null, 2)}</pre>
              ) : (
                <p>Registry revision {m.latest.revision}</p>
              )}
              {m.latest.detail?.source.archivedAt ? (
                <p>This website is now archived. Close and restore it before editing.</p>
              ) : (
                <button type="button" onClick={m.reapply}>
                  Reapply my draft to this revision
                </button>
              )}
              <p>Compare with your draft below. Reapplying keeps your fields and still requires Save.</p>
            </>
          ) : (
            <button type="button" disabled={m.busy} onClick={m.compare}>
              Reload for comparison
            </button>
          )}
        </div>
      )}
      <fieldset disabled={m.busy || m.conflict}>
        <div className="site-grid">
          <label>
            Website name
            <input {...register('name')} maxLength={120} required />
          </label>
          <label>
            Key
            <input
              {...register('key')}
              placeholder="example_jobs"
              readOnly={!!source}
              maxLength={64}
              required
            />
          </label>
          <label>
            Sort order
            <input type="number" {...register('sortOrder', { valueAsNumber: true })} />
          </label>
          <label>
            Query limit
            <input
              type="number"
              min={1}
              max={10}
              placeholder="Inherit"
              {...register('maxQueries', cap)}
            />
          </label>
          <label>
            Page limit
            <input type="number" min={1} max={10} placeholder="Inherit" {...register('maxPages', cap)} />
          </label>
        </div>
        <h3>Search prefixes</h3>
        <p>Enter a hostname with an optional path. Omit the scheme.</p>
        {domains.fields.map((d, i) => (
          <div className="site-row" key={d.rowKey}>
            <label>
              Prefix {i + 1}
              <input
                {...register(`searchDomains.${i}.searchPrefix`)}
                placeholder="example.com/jobs"
                required
              />
            </label>
            <label>
              Order {i + 1}
              <input
                type="number"
                {...register(`searchDomains.${i}.sortOrder`, { valueAsNumber: true })}
              />
            </label>
            <label>
              <input type="checkbox" {...register(`searchDomains.${i}.enabled`)} /> Enabled
            </label>
            <button
              type="button"
              disabled={domains.fields.length === 1}
              onClick={changeRows(() => domains.remove(i))}
            >
              Remove prefix {i + 1}
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={domains.fields.length >= 16}
          onClick={changeRows(() =>
            domains.append({ ...blankDomain, sortOrder: domains.fields.length })
          )}
        >
          Add prefix
        </button>
        <h3>Allowed result scopes</h3>
        {scopes.fields.map((d, i) => (
          <div className="site-row" key={d.rowKey}>
            <label>
              Host {i + 1}
              <input
                {...register(`allowedUrlScopes.${i}.hostname`)}
                placeholder="example.com"
                required
              />
            </label>
            <label>
              Path {i + 1}
              <input {...register(`allowedUrlScopes.${i}.pathPrefix`)} required />
            </label>
            <label>
              <input type="checkbox" {...register(`allowedUrlScopes.${i}.allowSubdomains`)} /> Subdomains
            </label>
            <button
              type="button"
              disabled={scopes.fields.length === 1}
              onClick={changeRows(() => scopes.remove(i))}
            >
              Remove scope {i + 1}
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={scopes.fields.length >= 16}
          onClick={changeRows(() => scopes.append({ ...blankScope }))}
        >
          Add scope
        </button>
        <h3>URL rules</h3>
        <p>One entry per line. Include at least one job pattern. Unknown parameters are kept.</p>
        <div className="site-grid">
          {rules.map(([name, label]) => (
            <Controller
              key={name}
              control={control}
              name={name}
              render={({ field }) => (
                <label>
                  {label}
                  <textarea
                    ref={field.ref}
                    onBlur={field.onBlur}
                    defaultValue={field.value.join('\n')}
                    onChange={(e) => field.onChange(lines(e.target.value))}
                    rows={3}
                    placeholder={name === 'jobUrlPatterns' ? '/jobs/[0-9]+' : undefined}
                  />
                </label>
              )}
            />
          ))}
        </div>
        <h3>Offline validation</h3>
        <label>
          Example URLs
          <textarea
            rows={3}
            placeholder="Up to five URLs, one per line"
            value={examples}
            onChange={(e) => setExamples(e.target.value)}
          />
        </label>
        <p>Examples are checked locally, never fetched or saved.</p>
        <button type="button" onClick={validate}>
          Test URLs
        </button>
        {checks && (
          <div role="status">
            {checks.examples.map((v) => (
              <p key={v.index}>
                Example {v.index + 1} · {v.reason}
              </p>
            ))}
            <p>
              {checks.compatibility === 'NO_PROVIDER'
                ? 'No search provider is configured.'
                : 'A provider must support the required path scope.'}
            </p>
          </div>
        )}
        {invalid && <p role="alert">{invalid}</p>}
        {Object.keys(errors).length > 0 && (
          <p role="alert">
            Check these fields before continuing: {Object.keys(errors).join(', ')}. Use a lowercase key
            starting with a letter, limits of 1–10 or blank, and complete prefix, scope and pattern rows.
          </p>
        )}
        <div className="site-actions">
          <button type="submit" className="site-primary">
            {source ? 'Save changes' : 'Save website'}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
