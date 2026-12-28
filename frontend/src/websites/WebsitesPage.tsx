import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useWebsites } from './useWebsites'
import { WebsiteForm } from './WebsiteForm'
import { VerificationReview } from './VerificationReview'
import type { WebsiteSource } from '@job/shared'

function reason(source: WebsiteSource) {
  if (source.archivedAt) return 'Archived'
  if (source.eligible) return 'Eligible'
  if (!source.enabled) return 'Disabled'
  if (source.verificationStatus !== 'VERIFIED') return 'Needs review'
  return 'No enabled, verified prefix'
}
export function WebsitesPage({ csrf, onSaved }: { csrf: string; onSaved: () => void }) {
  const m = useWebsites(csrf, onSaved)
  const { data, isPending, isError } = m.query
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [m.editor, m.pages, m.conflict])
  const filtered = Object.keys(m.filters).length > 0
  return (
    <div className="sites">
      <Link className="eyebrow" to="/">
        ← Dashboard
      </Link>
      <div className="site-heading">
        <h1 ref={heading} tabIndex={-1}>
          Websites
        </h1>
        {m.editor ? (
          <button type="button" disabled={m.busy} onClick={m.refresh}>
            Close and discard
          </button>
        ) : (
          <button
            type="button"
            disabled={m.busy || !data || isError}
            className="site-primary"
            onClick={() => data && m.begin(data.revision)}
          >
            Add website
          </button>
        )}
      </div>
      <p>
        Manage sources for future runs. A website and at least one enabled prefix must be verified before
        use.
      </p>
      {m.notice && (
        <p className="site-note" role="status">
          {m.notice}
        </p>
      )}
      {m.error && (
        <div role="alert" className="site-note">
          {m.error}{' '}
          {m.conflict && (!m.editor || m.editor.review) && (
            <button onClick={m.refresh}>Reload websites</button>
          )}
        </div>
      )}
      {m.editor ? (
        <div className="site-card">
          {m.editor.review ? <VerificationReview model={m} /> : <WebsiteForm model={m} />}
        </div>
      ) : (
        <>
          {data && !isError && (
            <div className="site-note" role="status">
              {data.setup.state === 'empty'
                ? 'No eligible websites. Verify and enable a source before searching.'
                : data.setup.state === 'ready'
                  ? data.setup.eligibleCount + ' eligible across all websites'
                  : 'Eligibility unavailable.'}
            </div>
          )}
          <form
            autoComplete="off"
            className="site-filters"
            onSubmit={(e) => {
              e.preventDefault()
              const entries = Array.from(new FormData(e.currentTarget), ([key, value]) => [
                key,
                String(value).trim()
              ]).filter((pair) => pair[1])
              m.filter(Object.fromEntries(entries))
            }}
            onReset={() => m.filter({})}
          >
            <label>
              Search websites
              <input name="q" type="search" placeholder="Name or key" maxLength={120} />
            </label>
            <label>
              Requested
              <select name="enabled">
                <option value="">All</option>
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </select>
            </label>
            <label>
              Eligibility
              <select name="eligible">
                <option value="">All</option>
                <option value="true">Eligible</option>
                <option value="false">Ineligible</option>
              </select>
            </label>
            <label>
              Verification
              <select name="verification">
                <option value="">All</option>
                {['PENDING', 'VERIFIED', 'REJECTED'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" name="includeArchived" value="true" /> Include archived
            </label>
            <button type="submit" disabled={m.busy}>
              Apply filters
            </button>
            <button type="reset" disabled={m.busy}>
              Clear
            </button>
          </form>
          {isPending ? (
            <p role="status">Loading websites…</p>
          ) : isError ? (
            <p role="alert">
              Websites unavailable or page outdated. <button onClick={m.refresh}>Reload websites</button>
            </p>
          ) : (
            data && (
              <>
                {!data.items.length && (
                  <p>
                    {filtered
                      ? 'No websites match these filters.'
                      : 'No websites yet. Add a website to begin.'}
                  </p>
                )}
                {data.items.map((source) => {
                  const path = '/' + source.id
                  const expected = { expectedVersion: source.version, expectedRevision: data.revision }
                  return (
                    <article className="site-card" key={source.id} aria-label={source.name}>
                      <div className="site-heading">
                        <h2>{source.name}</h2>
                        <strong data-ready={source.eligible}>{reason(source)}</strong>
                      </div>
                      <p>
                        {source.key} · {source.enabled ? 'Enabled' : 'Disabled'} ·{' '}
                        {source.verificationStatus}
                        {source.verifiedAt && ' · ' + new Date(source.verifiedAt).toLocaleDateString()}
                      </p>
                      <ul>
                        {source.searchDomains.map((d) => (
                          <li key={d.id}>
                            {d.searchPrefix} · {d.enabled ? 'On' : 'Off'} · {d.verificationStatus}
                          </li>
                        ))}
                      </ul>
                      <p>
                        Queries {source.maxQueries ?? 'inherited'} · Pages{' '}
                        {source.maxPages ?? 'inherited'} · Order {source.sortOrder}
                      </p>
                      <fieldset disabled={m.busy || m.conflict} className="site-actions">
                        {source.archivedAt ? (
                          <button
                            onClick={() =>
                              m.save({ method: 'post', path: path + '/restore', data: expected })
                            }
                          >
                            Restore disabled
                          </button>
                        ) : (
                          <>
                            <button onClick={() => m.open(source.id)}>Edit</button>
                            <button onClick={() => m.open(source.id, true)}>Review</button>
                            <button
                              onClick={() =>
                                m.save({
                                  method: 'patch',
                                  path: path + '/enabled',
                                  data: { ...expected, enabled: !source.enabled }
                                })
                              }
                            >
                              {source.enabled ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              className="archive"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    'Archive ' + source.name + '? History will be preserved.'
                                  )
                                )
                                  void m.save({
                                    method: 'delete',
                                    path,
                                    data: { ...expected, confirmed: true }
                                  })
                              }}
                            >
                              Archive
                            </button>
                          </>
                        )}
                      </fieldset>
                    </article>
                  )
                })}
                <div className="site-actions">
                  <button disabled={!m.pages.length || m.busy} onClick={m.previous}>
                    Previous
                  </button>
                  <span>Page {m.pages.length + 1}</span>
                  <button
                    disabled={!data.nextCursor || m.busy}
                    onClick={() => data.nextCursor && m.next(data.nextCursor)}
                  >
                    Next
                  </button>
                </div>
              </>
            )
          )}
        </>
      )}
    </div>
  )
}
