# Foundation checks

SESSION-019 • TEST-007–011 use Node 26.15.1 and npm 11.21.3. The owner-installed ledger and @job/shared workspace are present. A clean install resolves the lock. Tests include real Axios against Express on an ephemeral loopback port, sanitized disconnected-client handling, all seven shell routes, real infrastructure recovery, rollback injection, replay and drift. This suite does not claim browser automation, provider qualification or hosted CI.

Use Node 26 from the root. Run npm ci --ignore-scripts, npm run typecheck, npm run build and npm test. Build outputs are under node_modules/.cache/job-api and job-web until the ignore policy can be updated. A clean install removes these generated outputs.

With 5433, 13001 and 15173 free, npm run smoke checks missing configuration, a synthetic unavailable PostgreSQL listener, API liveness, concurrent degraded readiness, log markers and Vite startup. It does not launch external providers.

DEC-015 • Run `npm run verify` from the root. Use Node 26.15.1 and local Docker with postgres:18-alpine and redis:8-alpine already cached. Free ports 5433, 6380, 13001 and 15173 first. The command runs ESLint, workspace type checks, tests, offline governance regressions, offline smoke, production builds, Docker integration and shared contract checks. Module 1.2 will extend it with verify:tracking.

The integration test creates a random local Compose project with disposable credentials and job_finder_test. It stops and starts each dependency and probes recovery without recreating the clients. A compiled API child runs with a TCP destination guard. It checks 90 requests and a 30 s event-loop sample. An injected insert failure must roll back the real runner's first table creation. Replay must preserve the ledger, the runtime login must lack ledger access, and drift must fail. Cleanup removes only this run's resources. Never supply production credentials. Missing owner-installed files prevent a pass.
