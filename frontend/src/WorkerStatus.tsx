import { useEffect, useState } from 'react'
import type { StatusData } from '@job/shared'
import { checkSystem } from './services/api'

function observed(value: string | null) {
  return value && <time dateTime={value}>{new Date(value).toLocaleTimeString()}</time>
}

export function WorkerStatus() {
  const [data, setData] = useState<StatusData | null>()
  useEffect(() => {
    let request: AbortController | undefined
    async function poll() {
      if (document.hidden || request) return
      const current = new AbortController()
      request = current
      try {
        const value = await checkSystem(current.signal)
        if (!current.signal.aborted) setData(value)
      } catch {
        if (!current.signal.aborted) setData(null)
      } finally {
        if (request === current) request = undefined
      }
    }
    const clear = () => {
      request?.abort()
      request = undefined
    }
    const refresh = () => {
      clear()
      setData(undefined)
      void poll()
    }
    const hide = () => {
      clear()
      setData(undefined)
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) refresh()
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    window.addEventListener('focus', refresh)
    const interval = window.setInterval(() => void poll(), 10000)
    void poll()
    return () => {
      clear()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const count = data?.queuedCount
  return (
    <div className="worker-status" data-warning={data === null || data?.degraded}>
      <div role="status" aria-atomic="true">
        <strong>
          {data === undefined
            ? 'Checking background services…'
            : data === null
              ? 'Background status unavailable'
              : data.degraded
                ? 'Background services degraded'
                : 'Background services ready'}
        </strong>
        {data && (
          <span>
            Worker {data.worker} · Maintenance {data.maintenance}
          </span>
        )}
      </div>
      {data && (
        <>
          <div className="worker-detail">
            <span>
              Database {data.database} · Redis {data.redis}
            </span>
            {data.workerHeartbeatAt && <span>Worker heartbeat {observed(data.workerHeartbeatAt)}</span>}
            {data.maintenanceHeartbeatAt && (
              <span>Maintenance {observed(data.maintenanceHeartbeatAt)}</span>
            )}
            {data.lastReconciledAt && <span>Last queue check {observed(data.lastReconciledAt)}</span>}
          </div>
          {count != null && count > 0 && (
            <p>
              {count === 1001 ? '1,000+' : count} queued
              {data.oldestDueLagMs !== null && data.oldestDueLagMs > 0 && (
                <>
                  {' '}
                  · Oldest delay {Math.ceil(data.oldestDueLagMs / 1000)} s
                  {data.oldestDueLagMs === 86400000 ? ' or more' : ''}
                </>
              )}
            </p>
          )}
          {data.reasons.includes('OVERDUE') && <p>Queued work is overdue.</p>}
          {data.reasons.includes('REPAIR') && <p>Queue recovery needs a fresh check.</p>}
          {data.reasons.includes('ORPHAN') && <p>An earlier request needs review before retrying.</p>}
        </>
      )}
      {(data === null || data?.degraded) && (
        <p>Unattended work is unavailable. Keep the local API and worker running.</p>
      )}
      <p>Search providers are not configured.</p>
    </div>
  )
}
