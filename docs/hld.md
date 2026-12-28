# Job Finder high-level design

## MOD-04.01 • SESSION-040 approved design

The signed-in Websites route uses shared validation, the existing owner session and CSRF controls. The registry service reads and writes PostgreSQL through the restricted pool. PostgreSQL alone supplies each deployment's configuration. Offline checks evaluate examples locally. The dashboard distinguishes a registry with zero eligible sources from an unavailable service. The worker and accounting paths are unchanged. Future runs can consume a coherent eligible snapshot. See the [low-level contract](lld.md) and [acceptance cases](testing.md).

## MOD-03.01 • SESSION-034 approved design

SESSION-038 • The signed-in shell now reads GET /api/system/status. Owner checks precede a shared in-flight sample of the restricted database aggregate and Redis ping. The status panel separates worker and maintenance freshness, shows measured queue delay and clears on session loss. No scheduler or configured provider is implied. Keep the local worker limited to enrolled test fixtures.

SESSION-038 • The installed maintenance guard passed fresh and populated upgrade checks. Five process interruptions across enqueue, acknowledgement, claim, dispatch and the receipt checkpoint followed by replacement of empty fixture Redis yielded one synthetic submission and one completed page. PostgreSQL remains authoritative. No persistent worker enrollment or external traffic.

SESSION-037 • The BLK-018 correction enforces the independent maintenance authorization across database lock waits. The candidate passed the isolated checks. Owner installation and full verification are pending. No API or UI change.

SESSION-036 • Owner installed the queue migration and shared status types locally. Only disposable PostgreSQL and Redis fixtures were exercised. BLK-018 blocks execution approval because settlement must respect the independent maintenance deadline after contention. Readiness and the operator UI remain pending.

At the PH-02 baseline the API can report connectivity even with no worker. The shell queries liveness. No installed BullMQ, worker entrypoint or worker status contract exists. The pool requires job_runtime, max four connections. The single-probe Redis client intentionally fails fast. Compose binds Redis 8 to loopback 6380 with AOF, noeviction, 96 MiB Redis ceiling and 256 MiB container. PostgreSQL 18 uses 5433 and 512 MiB. An unrelated listener on 6379 is outside scope.

Keep PostgreSQL as authority for all ownership, time, due work, attempts and results. Run one separate npm run worker process with three BullMQ consumers. Redis accelerates delivery and can disappear. Search handles SUBMIT, POLL and FETCH. Maintenance handles WAKE and SETTLE, plus an independent liveness fixture. Delivery handles a separate inert DELIVERY fixture. No generic arbitrary task runner. A DB reconciliation loop and lease renewal run independently of the HTTP process and of blocked Redis commands. API shutdown must leave the worker operating.

```mermaid
sequenceDiagram
    participant F as Isolated fixture
    participant D as PostgreSQL
    participant W as Worker process
    participant Q as Redis
    F->>D: Commit PENDING, snapshot, slot and intent
    W->>D: Read bounded eligible generations
    W->>Q: Add stable ID outside transaction
    alt Redis unavailable or ACK lost
        W->>D: Startup and 30 s repair from current DB state
    else Enqueued
        W->>D: Conditional ACK if still outstanding
    end
    Q-->>W: At least once, possibly before ACK
    W->>D: Claim due generation, rotate fence and record dispatch
    alt Receipt available
        W->>D: Commit protected reference, consume and schedule POLL
    else Uncertain or cancelled
        W->>D: Fence and quarantine, retain liability
    end
```

The critical path is a short DB commit, enqueue, conditional claim and checkpoint. Redis latency and DB contention delay execution. A slow search must leave heartbeat, recovery and delivery capacity. Measure cold start and lost-Redis recovery separately. Only LOCAL is in scope. Sleeping hosts must show degraded execution. No cloud capacity claim.

## MOD-02.02 • Repository boundary

The authenticated server selects the active profile. The worker presents a committed run ID and a current fence. A restricted pg pool shared with readiness supplies one client per transaction. Parameterized repository calls invoke bounded PostgreSQL functions. PostgreSQL commits before any external handoff. Redis, adapters, queues and HTTP remain outside this layer. The backend remains the identity boundary for this single-owner installation.

## PH-02 • MOD-02.01 storage boundary

The migration owner controls DDL and the private schema ledger. The restricted runtime consumes explicit projections. The API still authenticates one owner in memory. PostgreSQL enforces relationships and owns committed history, quota liabilities, schedules and durable intents. Redis carries notifications and jobs only. A failed migration stops promotion. Do not switch to a file registry, fall back to a key from another category or accept traffic on an incompatible schema. No change to application topology or readiness in this module.

```mermaid
flowchart LR
  A[Administrative runner] --> L[Ledger and schema]
  P[Profile and registry] --> S[Run snapshot and lease]
  S --> Q[Query and logical slot]
  Q --> B[Native batch and observations]
  B --> U[Owner URL history]
  S --> I[Outbox and delivery]
  E[Bound credential version or qualified keyless route] --> R[Attempt and fence]
  Q --> R
  R --> W[Shared windows and permit]
  R --> B
```

MOD-01.03 uses one loopback API instance as the owner authentication boundary. The API gates private requests independently of the React route guard. Only minimal health, readiness and sign-in bootstrap are public. Authentication state is volatile and separate from PostgreSQL business records and Redis queues. No provider configuration is required.

MOD-01.02 tooling runs outside the application. Node reads the existing planning and tracking documents. The CI job uses disposable Compose services on a Linux runner. No application runtime dependency, live provider connection or new persistent service is added.

SESSION-019 • MOD-01.01. The frontend and Express workspaces consume @job/shared 0.1.0 for HTTP envelopes. Express probes PostgreSQL on 5433 and Redis on 6380. Both run in Compose with persistent volumes. Administrative migrations own the ledger. Readiness reports connectivity only. No queue, worker or external provider traffic.

Design beyond the local foundation remains planned • §§7–10,27–33 • [decisions](tracking/decision.md) • [capacity](performance.md) • [threats](security.md)

## Context and trust boundaries

```mermaid
flowchart LR
 Owner[Single owner] -->|Profile, optional resume, approval| J[Job Finder]
 J -->|Consented vocabulary only| L[Approved LLM destinations]
 J -->|Validated queries and locale| S[Eligible search connections]
 S -->|Untrusted titles, links, snippets| J
 J -->|Verified attachment and confirmed address| R[Resend]
 J -->|Private history and workbook| Owner
```

Indexed portals and ATS boards can expose different title variants. Coverage is incomplete and duplicate vacancies can have distinct URLs. No automated path opens a job page. One owner, one profile and one active search. No registration. Private data stays on the service side except explicitly authorized flows above. Never put provider credentials in React.

## Containers and data flow

```mermaid
flowchart TD
 subgraph Browser
 UI[React static client]
 end
 UI -->|HTTPS session and CSRF| API[Express API]
 subgraph Private deployment
 API -->|Commands and reads| PG[(PostgreSQL)]
 PG -->|Durable due intents| D[Worker reconciler]
 D --> Q[(Redis BullMQ)]
 Q -->|Search, maintenance, delivery| W[Worker handlers]
 W -->|Fenced writes| PG
 W --> A[ArtifactStore]
 API -->|Authorized download| A
 end
 W -->|Bounded outbound HTTPS| P[LLM, search and mail adapters]
```

DEC-001–009 and DEC-011–013. One TypeScript modular monolith, separate HTTP and worker processes sharing services. PostgreSQL owns settings, versions, credentials, snapshots, history, active slot, attempts, leases, delivery and schedule. Redis transports repeatable jobs and non-secret invalidation. Browser refreshes committed projections. Filesystem or PostgreSQL owns verified bytes. See [critical sequences](lld.md).

## REV-005 search boundary

Read [§15.3 Search Providers](../MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md) and DEC-024. Settings commits configuration and evidence to PostgreSQL. Worker admission reads live policy for each action and reuses existing credential, quota, dispatch and recovery services. The application composition root binds typed adapters. No provider imports in the orchestrator.

```mermaid
flowchart LR
 P[Preferences + source snapshot] --> I[Immutable intent and logical operation]
 I --> R[Capability and priority router]
 R --> D[(PostgreSQL admission and shared quotas)]
 D -->|Fenced reservation| T[Single HTTP action]
 T -->|Normalized batch| V[Registry and URL validation]
 V --> H[(History and checkpoint)]
 H --> X[Verified workbook] --> M[Independent Resend delivery]
 T -->|Temporary failure or pending job| Q[Durable delayed wake]
 Q --> R
```

Freeze approved scope, strategy, generated text, limits and output. Live safety, verification, credential revocation and priority govern subsequent attempts. Provider replacements restart at their own initial position unless continuity is proven. Preserve coverage provenance. Redis is advisory for cache invalidation. Keep API, worker, maintenance and delivery capacity independent. Share concurrency and billing constraints across replicas. Optional isolated SearXNG is never required for startup.

## Planned workspace

- frontend/src contains React entry, layouts, components, pages, hooks and Axios services. Vite, Tailwind, Router, TanStack Query, RHF, Zod and Lucide support forms and accessible navigation.
- backend/src separates Express app/server and worker, config, routes, middleware, thin controllers, services, repositories, providers, jobs and pipeline. Use ESM, pg, Helmet, CORS, rate limiting, pino/http logging and Multer. Place migrations in backend/migrations, sanitized fixtures in backend/tests/fixtures.
- shared/types provides common Zod DTOs through npm workspaces. Root tooling, scripts/governance, .github/workflows, Compose and README arrive in their owning modules. docs/api.md, database.md, testing.md and runbook.md follow actual contracts.

## Critical path and load

Commit submission before returning 202. Snapshot only eligible sources and routes. Finish bounded generation or reuse approved preview, then favor first persisted result and breadth over depth. Each provider call leaves a reservation before external I/O. Each page commits independently. Stabilize search then verify workbook. Hand off delivery independently. Provider latency dominates the illustrative scan, while parsing and packaging can starve heartbeats on small hosts. Start with one replica, search 3, LLM 2, delivery 1, CPU 1, dedicated maintenance capacity. Back off under pool, queue, response or RSS pressure. Never scale workers without shared admission and fencing. Quantitative assumptions and idle costs are in [performance](performance.md).

## Normal and degraded layouts

| Profile | Ingress and execution | Persistence and limitations |
|---|---|---|
| LOCAL | Loopback Vite and host API plus host worker | Compose PostgreSQL and Redis, shared filesystem. Machine off pauses work. |
| FREE_DEMO | Static SPA plus sleeping API or same origin Render, local outbound worker | Same remote Neon and compatible TCP/TLS Redis, bounded PostgreSQL blobs. Cold API delays interaction. Offline worker means queued only. |
| FULL_VM | Caddy HTTPS to SPA and private API, continuous Compose worker | Named DB, Redis and shared artifact volumes. Requires VM uptime, backups and private admin. |
| MANAGED_ALWAYS_ON | Managed HTTPS and persistent API and worker | Approved paid resources with durable shared services and measured ceilings. |

Prefer same origin. Check actual cookies, CSRF, credentials and SPA fallback on split hosts. No keep-alive tricks, serverless worker or implicit sync. Migrate once before readiness. Keep test, local and production namespaces disjoint. Within one deployment share DB, Redis, secret versions and artifact backend.

| Failure | Visible behavior and recovery |
|---|---|
| API sleeps or worker disappears | Show stale state, heartbeat and scheduler readiness separately. Worker reconciles without API. On return reclaim expired leases and bounded missed occurrences. |
| DB missing or incompatible | Fail readiness, reject new work and provider reservations. No file fallback or reseed. Recover from encrypted backup and verify checksums and decryption. |
| Redis lost | Keep intents pending, expose degraded state and recreate missing jobs from DB on startup and every 30 s. |
| Provider throttled | Preserve attempts, continue eligible work, checkpoint waits, recover by scope or finalize at deadline. No billing guarantee across crashes. |
| Storage full or artifact missing | Retain URLs, mark artifact unavailable, block delivery and regenerate from committed data when capacity returns. |
| Mail uncertain | Keep outcome independent, reconcile before retry and warn of duplicate risk. |

Keep historical URL identity and enough tombstones for dedup. Proposed DEC-010 windows require approval. Preserve active runs, pending artifacts and delivery, unresolved attempts and budget evidence. Separate DB, volume and secret backups. See [feasibility and risks](feasibility.md).
