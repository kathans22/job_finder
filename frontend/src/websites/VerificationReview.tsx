import type { useWebsites } from './useWebsites'
export function VerificationReview({ model: m }: { model: ReturnType<typeof useWebsites> }) {
  const { source, revision, review } = m.editor!.detail!
  if (!review) return <p>This source is archived. Restore it before review.</p>
  const choices = (
    <>
      <option value="">Choose a decision</option>
      <option value="VERIFIED">Verify</option>
      <option value="REJECTED">Reject</option>
    </>
  )
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        void m.save({
          path: '/' + source.id + '/verify',
          method: 'post',
          data: {
            expectedRevision: revision,
            expectedVersion: source.version,
            reference: review.reference,
            decision: values.get('source'),
            prefixes: review.prefixes.map((p) => ({ ...p, decision: values.get(p.id) }))
          }
        })
      }}
    >
      <h2>Review {source.name}</h2>
      <p>
        Offline examples check rules only. A failed example cannot grant eligibility. Review does not
        enable a disabled website.
      </p>
      <p>
        Evidence for version {source.version} · {review.reference.slice(0, 22)}…
      </p>
      <ul>
        {review.examples.map((v) => (
          <li key={v.index}>
            Fixture {v.index + 1} · {v.reason}
          </li>
        ))}
      </ul>
      <fieldset disabled={m.busy || m.conflict}>
        <label>
          Website decision
          <select required name="source">
            {choices}
          </select>
        </label>
        {review.prefixes.map((p) => (
          <label key={p.id}>
            Prefix · {source.searchDomains.find((d) => d.id === p.id)?.searchPrefix}
            <select required name={p.id}>
              {choices}
            </select>
          </label>
        ))}
        <button className="site-primary" type="submit">
          Save review
        </button>
      </fieldset>
    </form>
  )
}
