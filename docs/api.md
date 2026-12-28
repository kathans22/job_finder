# Local API

## MOD-04.01 • Local registry API

The Websites page requests ten rows at a time. Changing filters starts at the first page. The client sends the list revision on create and the revision and source version on changes. A stale edit requires comparison. The owner must confirm a last-source warning before the client can resend with confirmZero. A timeout or unknown outcome requires checking the saved state. No automatic mutation retries.

SESSION-047 • All nine [website routes](lld.md) passed the original authenticated lifecycle and request-limit checks in isolated storage. Results cover a missing schema, a healthy registry with zero eligible sources, conflicts, disabled restore, restart and recovery. Windows API Redis initialization defers TCP_NODELAY to the connection event. List responses preserve the single-read revision, validate every row including lookahead in groups of eight and keep the original cursor and size bounds. See [timing evidence](performance.md). No deployment or public application release.

## MOD-04.01 • Historical SESSION-042 checkpoint

SESSION-042 • The nine /api/websites operations in [the approved contract](lld.md) use the owner session, origin and CSRF controls. POST /validate returns indexed offline results. Production readiness checks the restricted schema, and private status includes the registry setup observation. The typed action handlers compiled. Before installation both readiness and authenticated list returned 503. Installed readiness returned 200. BLK-021 prevents release.

## MOD-03.01 • Authenticated system status

GET /api/health and GET /api/health/ready remain minimal and unchanged. GET /api/system/status uses no-store and runs after exact host, allowed origin, rate and session checks. Reject unauthenticated, denied and throttled requests with the existing 401/403/429 envelopes. No write endpoint. Use a strict shared Zod success envelope with data fields api (online), database and redis (ready, unavailable or unknown), worker and maintenance (ready, stale, offline, draining or unknown), workerHeartbeatAt, maintenanceHeartbeatAt, lastReconciledAt (nullable UTC), oldestDueLagMs and queuedCount (bounded nullable integers), degraded and a bounded reason enum list. Sample DB time, project only aggregates. Return partial observations within 2.5 s or generic 503 if none can be trusted. Preserve unknowns when dependencies fail. No public diagnostics or internal IDs.

Each response uses the fixed message “System status”. Only concurrent requests share a sample. With one working source, the failed dependency reports unavailable or unknown at timeout. Missing database evidence leaves activity unknown and all times and counts null. No heartbeat with a healthy database means offline. The API caps queuedCount at 1001 and oldestDueLagMs at 86400000. The UI displays these as lower bounds. A null lag means no measured queue age. A future due time has zero delay.

| Reason | Observation |
|---|---|
| DATABASE or REDIS | The dependency failed or timed out |
| WORKER | Missing, draining, stale after 20 seconds or offline after 60 seconds |
| MAINTENANCE | Missing, draining, stale after 60 seconds or offline after 90 seconds |
| OVERDUE | Earliest queued action more than 30 seconds overdue |
| REPAIR | No recorded reconciliation or last completion older than 30 seconds |
| ORPHAN | Outstanding evidence requires review |

Retry status only at the next visible poll. For a persistent warning, check local API access and the worker heartbeat, then maintenance and due lag. Preserve unresolved attempts and holds during recovery. Never manually replay a handoff with an unknown result.

The API listens on loopback. The default port is 3000 and the allowed browser origin is http://127.0.0.1:5173. The web client can set VITE_API_URL to its local API origin. Send cookies with requests. Responses use no-store and X-Request-ID. The API accepts at most 16 KiB of JSON and applies a global limit of 120 requests per minute per IP.

## Public health checks

GET /api/health returns HTTP 200 with data.status set to ok. GET /api/health/ready checks PostgreSQL and Redis connectivity. It returns 200 with ready or 503 with NOT_READY and a request ID. Neither endpoint checks the schema or provider credentials.

## Owner access

| Method and route | Request | Successful response |
|---|---|---|
| GET /api/auth/challenge | No session required | Five-minute HttpOnly challenge cookie and a single-use CSRF token |
| POST /api/auth/login | Exact allowed Origin, challenge cookie, X-CSRF-Token and JSON containing only passcode | Replaces the previous session, sets an HttpOnly cookie and returns csrfToken and expiresAt in epoch milliseconds |
| GET /api/auth/session | Valid session cookie | Current csrfToken and absolute expiresAt |
| POST /api/auth/logout | Valid session cookie, exact allowed Origin and session X-CSRF-Token | Revokes the session, clears the cookie and returns signedOut true |

Login permits five challenge-validated attempts per IP in 15 minutes. Request a fresh challenge for each attempt. Invalid input returns 400, wrong credentials or an absent session 401, denied origin or CSRF 403, overlapping verification 409 and rate limiting 429. Cookies use SameSite Strict and the Secure flag for HTTPS.

One in-memory session expires after eight hours. A successful replacement login or API restart invalidates it. If sign-out cannot be confirmed, the mounted page stays locked. Reloading can reuse a surviving session. Restart the local API before leaving the machine in that case.

Keep passcodes, cookies and CSRF tokens out of browser storage, logs and URLs. All application routes and downloads require authentication. Business APIs are still pending.
