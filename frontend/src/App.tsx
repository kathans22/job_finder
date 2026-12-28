import { useState } from 'react'
import { WebsitesPage } from './websites/WebsitesPage'
import { WorkerStatus } from './WorkerStatus'
import { Link, NavLink, Route, Routes } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { checkHealth } from './services/api'

const pages = [
  ['Profile', 'Set your job preferences'],
  ['Resume', 'Manage your resume'],
  ['Websites', 'Choose job sites'],
  ['Search', 'Find opportunities'],
  ['History', 'Review past searches'],
  ['Settings', 'Manage provider connections']
] as const

function Dashboard() {
  return (
    <>
      <p className="eyebrow">Personal workspace</p>
      <h1>Dashboard</h1>
      <p className="intro">
        Your job search starts here. Explore the workspace while setup is in progress.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {pages.map(([title, hint], index) => (
          <Link className="card" key={title} to={'/' + title.toLowerCase()}>
            <div className="flex justify-between">
              <span className="number">0{index + 1}</span>
              <span aria-hidden>↗</span>
            </div>
            <h2>{title}</h2>
            <p>{hint}</p>
          </Link>
        ))}
      </div>
    </>
  )
}

export function App({ onLogout, csrf }: { onLogout?: () => void; csrf?: string }) {
  const [statusVersion, refreshStatus] = useState(0)
  const health = useQuery({ queryKey: ['health'], queryFn: checkHealth, retry: false })
  return (
    <div className="min-h-screen md:flex">
      <aside>
        <Link to="/" className="brand">
          <span aria-hidden>⌕</span> Job Finder
        </Link>
        <nav aria-label="Workspace">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          {pages.map(([name]) => (
            <NavLink key={name} to={'/' + name.toLowerCase()}>
              {name}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="flex-1 min-w-0">
        <header>
          <span>Local workspace</span>
          <div className="session-actions">
            <button
              onClick={() => void health.refetch()}
              disabled={health.isFetching}
              title="Check API again"
            >
              <span aria-live="polite">
                {health.isFetching
                  ? 'Checking API…'
                  : health.isError
                    ? 'API offline · Retry'
                    : 'API online'}
              </span>
            </button>
            {onLogout && (
              <button type="button" className="logout" onClick={onLogout}>
                Sign out
              </button>
            )}
          </div>
        </header>
        {onLogout && <WorkerStatus key={statusVersion} />}
        <section>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            {pages.map(([name, hint]) => (
              <Route
                key={name}
                path={'/' + name.toLowerCase()}
                element={
                  name === 'Websites' && csrf ? (
                    <WebsitesPage csrf={csrf} onSaved={() => refreshStatus((n) => n + 1)} />
                  ) : (
                    <>
                      <Link className="eyebrow" to="/">
                        ← Dashboard
                      </Link>
                      <h1>{name}</h1>
                      <p className="intro">{hint}. This feature is still in development.</p>
                    </>
                  )
                }
              />
            ))}
            <Route path="*" element={<Link to="/">Page not found · Return to dashboard</Link>} />
          </Routes>
        </section>
      </main>
    </div>
  )
}
