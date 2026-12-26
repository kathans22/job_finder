# Critical low-level contracts

## MOD-03.01 • SESSION-034 approved design

**Storage.** 002 has a unique PENDING/RUNNING slot and UUID execution_token. 005 already stores stream generations, immutable attempt fences, protected references, checkpoints, debits and permits. 006 has dispatch_intents with one typed owner, unique logical_job_id and generation, available_at and PENDING/ACKNOWLEDGED/CANCELLED. Its kind check does not express SUBMIT, FETCH, WAKE or SETTLE directly, and its partial due index omits acknowledged rows. 007 grants the routine owner SELECT/INSERT on intents, supplies no dispatcher update interface and creates RUNNING with a caller UUID in repository.claim. Its settle requires the original active lease. Using that interface to create pending work or to settle after reassignment is unsafe.

1. Append 008 only. Extend dispatch_intents through a 1:1 queue_actions table, preserving 006 kinds. Map SEARCH to SUBMIT/FETCH, POLL to POLL, RESUME to WAKE, MAINTENANCE to SETTLE or the heartbeat fixture, DELIVERY to DELIVERY. Keep TEST ineligible. Enforce matching parent kind and typed owner by composite keys and checked transactions. Every run action binds its run and immutable snapshot. Bind operation, attempt and stream through composite foreign keys when present. SETTLE carries an independent maintenance lease plus immutable attribution to the originating attempt. Delivery uses its own owner and fence. No untyped JSON owner.
2. Store one unique current action per logical step, monotonically increasing due generation, durable retry count, due/deadline timestamps, dispatch claim expiry, consumed or superseded time and outcome. Partial indexes on current outstanding due time plus ID and claim expiry must cover ACKed rows. Reuse intent available_at as authoritative due time. Keep an indexed next inspection time so healthy rows cannot starve later batches. Store a per-run bigint execution epoch paired with a DB-issued UUID and worker incarnation. Epoch starts at zero and rises on takeover, cancellation or supersession. These are separate from dispatch and native stream generations. Keep integers lossless across JS.
3. Add worker and maintenance observations, one current incarnation per fixture namespace, UTC DB timestamps, draining state, last successful reconciliation, oldest due lag and bounded reason codes. Heartbeat freshness cannot be supplied by an old incarnation. Add unique attempt-bound evidence and orphan references to 005 records. Store the synthetic native reference in the protected column, using authenticated encryption with test-only key material retained by the isolated harness across worker restarts. Bind ciphertext to owner, operation, stream and attempt. Missing or invalid protection quarantines. Never expose even the ciphertext outside the restricted flow.
4. Named SECURITY DEFINER routines only, non-login owner, fixed trusted search path with pg_temp last, qualified objects, revoke PUBLIC execute and creation, explicit minimal grants. No admin fallback or direct runtime DML. Freeze enrollment in an admin-owned fixture registry for disposable runs only. Unenrolled historical work is never consumed by this worker. Guard all legacy mutation paths for enrolled records at the SQL boundary, including claim, renewal, admission, settlement, batch, finish and mail. Test legacy callers independently. Do not overwrite authorization_fence or give stale writers a replacement lease. If this cannot preserve the existing PH-02 contracts, stop for impact review.
5. Fresh and populated 007 upgrade must leave earlier receipts, pending legacy work, slot uniqueness and role limits intact. Reuse the ordered runner and transaction helper. Pin 008 bytes in the harness. The existing role has no schema creation privilege after 007. Grant only necessary object privileges and restore any installation-only privileges within the migration transaction. Restrict SQL changes to the new file. No migration at worker or API startup.

**Interfaces.** Each call in backend/src/repositories/dispatch.ts uses the checked-out client as first argument. No network side effects within a DB transaction. Acquire applicable registry and source rows, owner and occurrence, execution lease, operation budget, settings and destination, scope parents and windows, keys, checkpoint and intent in one consistent order, sorted by ID within each class. Read candidates without holding intent locks across owner acquisition. After lock waits recheck DB time, owner, lease, state, cancellation, version and deadline at conditional mutation. Retry only proven aborts within the existing transaction budget. Read back by identity on uncertain commit.

| Operation | Durable decision and response |
|---|---|
| submitFixture(profile, run, revision, digest, occurrence?) | Server-selected fixture owner, coherent snapshot, one active slot, optional unique schedule UTC occurrence and generation 1 intent in one commit. PENDING has no worker lease. Return existing ID on identical replay, conflict on changed input. Preserve SKIPPED_ACTIVE and never replay a completed occurrence. |
| listDue(lane, cursor, limit), reserveEnqueue(id, generation), ack(id, generation, ticket) | Bounded indexed scan, short dispatch ticket, release client, add via Redis, conditional ACK after confirmation. An expired ticket is repairable. ACK cannot overwrite a consumed, cancelled or newer generation. |
| claimAction(id, generation, incarnation), beat(lease), cancel(run) | Validate lane, DB-derived action, due time, owner and active slot. Atomically win once, bind worker, epoch, UUID and expiry. Permit delivery before ACK. Every write checks matching live lease. Renew every 10 s for 60 s. Failed renewal stops work. Cancel revokes ownership and invalidates wakes immediately. |
| checkpoint(lease, action, evidence), defer(lease, due, cause) | Atomically consume generation, preserve immutable receipt and create at most one successor. Return next identity or terminal reason. Commit delayed state and release execution capacity. |
| reconcileAttempt(maintenanceLease, attempt, evidenceId), observe(incarnation), readStatus() | Resolve only evidence bound to the immutable attempt. No revival of business ownership. Return safe counts and timestamps via a separate read-only projection. |

**Delivery and repair.** Use a strict versioned job name and envelope containing only intent UUID and positive generation. Derive a stable ID such as jf-{logicalUUID}-g{generation} per queue. Initial logical UUID is the run ID. Persist separate logical IDs for distinct steps. Reject malformed, oversized, extra, cross-lane or mismatched jobs before business mutation. Redis grants no authority. Lookup includes current enrollment, owner, action, stream, attempt and incarnation. Never serialize secrets, leases, native references, URLs, queries, snapshots or raw errors.

- On startup, Redis reconnect and every 30 s perform a non-overlapping sweep including expired tickets and leases, due waits, missing pending or ACKed jobs, unresolved evidence and delivery. Enqueue delayed wakes using DB-derived delay, and enforce due time again at claim. If Redis is unavailable leave durable state repairable and surface degradation. Missing job after cleanup can be re-added with the same live ID. A retained terminal or wedged job must not suppress work forever. Under lock compare observed generation, unconsumed state and lack of valid execution before retiring it and installing a successor. Ignore delayed ACK and old delivery. Keep a single outstanding generation. Never treat ACK as completion.
- SUBMIT records RESERVED then fenced DISPATCHED before the inert handoff. Receipt, protected native ID, incomplete checkpoint and due POLL commit together. A receipt alone does not complete a batch. POLL schedules a later POLL or FETCH under the same binding. FETCH commits one batch and successor atomically. Keep native stream separate from delivery retries. Reject changed endpoint, credential or incompatible revision, repeated cursor or batch. Never follow returned URLs. No synthetic action can call a provider.
- Crash before proven dispatch permits release of an abandoned RESERVED hold only after fencing and checking every debit. Preserve local counters. DISPATCHED without a committed receipt becomes UNKNOWN with a quarantined orphan and retained uncertain usage. No blind retry. Store late evidence under a unique attempt and evidence version, even after cancellation. SETTLE compares trusted evidence to immutable ownership and settles debits once. Release expired fenced local permits once. Hold remote capacity until verified termination or upper lifetime. No remote cleanup. A repeated or conflicting receipt cannot refund or resume work.
- WAITING_FOR_KEY preserves the active slot and original cumulative budget, without a lease or sleeping handler. WAKE at the earlier known reset or deadline. Early signal supersedes the old generation transactionally. Recheck cancellation, eligibility and budget before a fresh claim. No recovery path means prompt blocker. Preserve 30 min cumulative wait, 120 min total, 300 maximum search HTTP actions and six per operation across restarts. Real HTTP actions permitted here are zero. Normal asynchronous poll delay is distinct from key wait. Keep run ownership durable without an executing lease while poll is pending, with an explicit outstanding action and no false crash recovery.
- Delivery never occupies the active search slot. Require the verified synthetic artifact, immutable delivery identity, current recipient confirmation and independent lease. Simulate outcome only. SENDING with uncertain outcome stays UNKNOWN pending evidence. No automatic resend, retries never repeat search.

## Limits and owner indication

Proposed fixture budgets require measurement. Begin with one search consumer at concurrency 3, maintenance 1 and delivery 1. Serialize competing actions per logical slot. Bound worker DB pool to four, reserve one checkout for control work and one for maintenance, bulk at most two. API keeps its separate pool of four. Respect 2 s acquisition and statement bounds. Use fair keyset pages of 16 per lane, at most two pages per sweep, O(log n + batch) indexed selection and O(batch) memory. Defer bulk admission at 64 outstanding queued jobs per lane, 500 ms pool wait or sustained memory pressure, resume below 32 and 250 ms after two healthy observations. Preserve control service, bound outstanding async operations to three, surface a saturated lane. Never block renewal behind a scan.

Use one BullMQ attempt with bounded stalled recovery. Persist retry policy in DB. For proven safe transient fixture failures propose at most three tries total with 1 s then 4 s delay and up to 20% jitter. Limit fixture polls to three at least 5 s apart within 60 s and remaining operation budget. Terminal exhaustion records a reason. Redis transport outages use bounded backoff and the reconciliation cadence without spending action attempts. Cap retained completed and failed jobs to 100 each per queue and age to one hour, trim event streams and measure memory. A queue record is never the audit record.

SIGINT/SIGTERM mark draining, stop admission, stop fetching locally, keep renewing during a 15 s drain, then abort remaining synthetic work, fence unfinished claims or let unreachable leases expire. Bound shutdown to 20 s including connection closure. Close workers, producers, Redis and pg resources. No global queue pause or flush. Verify forced termination and restart independently.

TASK-019 keeps GET /api/health and GET /api/health/ready minimal and unchanged. Add GET /api/system/status after owner middleware, no-store, exact host and allowed origin, rate and session checks before probes. Reject unauthenticated, denied and throttled requests with the existing 401/403/429 envelopes. No write endpoint. Use a strict shared Zod success envelope with data fields api (online), database and redis (ready, unavailable or unknown), worker and maintenance (ready, stale, offline, draining or unknown), workerHeartbeatAt, maintenanceHeartbeatAt, lastReconciledAt (nullable UTC), oldestDueLagMs and queuedCount (bounded nullable integers), degraded and a bounded reason enum list. Sample DB time, project only aggregates. Return partial observations within 2.5 s or generic 503 if none can be trusted. Preserve unknowns when dependencies fail. No public diagnostics or internal IDs.

The signed-in shell polls every 10 s while visible with a 3 s timeout, no automatic retries or overlapping requests. Clear stale results on failures, expiry, logout, page restoration and session change. Announce state changes accessibly with text and time. Mark worker stale after 20 s and offline after 60 s or absent registration. Track independent maintenance completion on a 30 s sentinel cadence, stale after 60 s, offline after 90 s. Expose overdue work beyond one sweep. Report queued without execution only when backed by evidence. Warn that unattended work is unavailable. Never imply a configured provider, running schedule, artifact, progress percentage or successful execution. Distinguish absent setup from service failure.

## MOD-02.02 • TASK-017 low-level interface

| Entry points | Required checks and safe output |
|---|---|
| readRegistry, updateSource | Owner authorization, coherent revision or expected-version conflict. Return a bounded aggregate and new revision. |
| readProfile, saveProfile, replaceResume | Server-selected profile, consent and version predicates. Return a bounded profile or resume metadata. |
| claimRun, renewLease, readHistory, appendEvent | Profile and immutable snapshot, schedule generation or current token. Return identifiers, bounded history and safe status. |
| readEligible, reserve, authorizeDispatch, settle | Exact typed authority and operation identity. Return safe reason, attempt ID, budget status and fence only where required by the caller. No raw key access. |
| upsertDiscoveries, commitBatch | Matching profile, run, checkpoint, stream and current lease. Return inserted flags, stable IDs and distinct counts. |
| recordOccurrence, attachWorkbook, prepareDelivery, recordOutcome | Current schedule or run, artifact checksum, confirmation and delivery key. Return references and safe state. |

Bind every value, including versions, as a parameter. Database failures use stable codes. Surface DENIED, INVALID, CONFLICT, STALE, CAPACITY, UNAVAILABLE or UNKNOWN_COMMIT without exception detail. No transaction retries for uncertain commit. Reconcile by the original unique identifier. Use one connection per transaction with automatic rollback, destruction on uncertain state and at most two retries for known serialization aborts or deadlocks of idempotent calls.

| Input contract | Atomic result |
|---|---|
| readProfile(), saveProfile(profile), replaceResume(profile, file) | Resolve active parent. Compare version under lock. Preserve confirmation only for unchanged recipient. Purge replaced text. |
| readRegistry(), updateSource(revision, source) | One snapshot. Lock singleton then parent. Validate child sets, reset verification and advance both versions once. |
| claimRun(lease, revision, digest, occurrence?), renewLease(lease), readHistory(profile, cursor?), appendEvent(lease, code), finishRun(lease) | Durable request and occurrence identity, lease, historical cursor and bounded safe events. |
| createOperation(lease, site, domain, query, slot), reserve(hold), authorizeDispatch(hold), settle(lease, attempt, evidence, receipt, result) | Shared lock order in MOD-02.01. Re-evaluate enabled destination, revision, auth, version, FREE_ONLY and DB time. Deduplicate scope IDs. All holds, counters and permits or none. Require monotonic evidence. Keep ambiguous usage charged. |
| commitBatch(lease, attempt, batch, urls) | Bind checkpoint to operation and generation. Deduplicate and sort normalized URLs, insert distinct run memberships and query observations. Count only newly inserted memberships. Return stable IDs and insertion flags on replay. |
| saveSchedule(profile, schedule), recordOccurrence(lease, revision, digest, occurrence), attachWorkbook(artifact, bytes), prepareDelivery(artifact, delivery), recordOutcome(profile, delivery, fence, state) | Require successful run, verified checksum and current confirmation. Keep intent generation and delivery key stable. No blind resend. |

The schema owns transactional guards. No general caller-supplied SQL, privileged session setting, outbound transport, raw errors or file registry. Bind exact numerics as decimal strings and return bigint counters losslessly.

The table omits the first argument, the checked-out client. Profile and source inputs carry their expected versions. Lease combines the server-selected profile, run and fence. Hold includes that lease, operation, attempt, route and decimal bound. providerSettings() exposes masked route configuration. readEligible lists structurally matching candidates only. A list entry does not authorize dispatch. The database verifies the binding against all applicable scopes, reserves each configured amount independently and compares each with the caller's ceiling. Reported remaining is reduced conservatively by outstanding usage. Unknown remote acceptance retains the permit and upstream liability. A stale fence cannot reconcile. Recovery and external receipt collection belong to later execution work.

claimRun stores the current server-selected profile preferences and registry snapshot. A schedule occurrence and its run or skip share a transaction. Each completed batch records membership and observation counters separately. The replay result preserves the original run novelty. Delivery authorization checks the stored recipient confirmation through the existing delivery trigger. No raw workbook or resume content enters a result.

### MOD-02.01 • PostgreSQL contract • TASK-015 and TASK-016

DEC-002, DEC-006, DEC-008, DEC-009, DEC-016 and DEC-025. This module owns SQL migrations and disposable schema tests. No controller, browser surface or queue job changes. TASK-017 implements these contracts through the restricted routines in 007. API authentication stays volatile under DEC-007. A server-derived owner and explicit profile are required for private data. The single-owner registry and settings are installation-wide. Child IDs cannot override a parent.

**Apply and recover.** The administrative runner enumerates consecutive regular SQL files. Read bytes once per file, hash the original bytes and decode strictly as UTF-8. Freeze 001 to the two documented historical digests. New installations record its LF digest, existing ledgers retain exactly their recorded bytes. Every other digest must match exactly. Reject drift, gaps and deleted scripts before commit. Advisory lock 41001 spans the transaction. Bound connection, lock and statement waits to 2 s, 2 s and 5 s. Roll back the full pending suffix and close the client on failure. No startup migration or automatic down script. Time O(total script bytes), memory O(largest script + ledger entries). Test fresh and upgrade paths without altering the real migration directory.

**Entity boundaries.** profiles owns resume versions, confirmation and consent. One active resume per profile. Archive sources without reusing UUID or slug. The source UUID and stable key travel together into queries and discoveries. Snapshot names and approved rules survive later edits. One PENDING or RUNNING slot per profile includes waiting runs and excludes drafts. Keep normalized URL identity per profile, first_seen_at as the only discovery timestamp and first_discovered_at as its reporting alias. Preserve first run identity, run membership and independent query observations on rediscovery. Keep typed timestamps in UTC. Never treat a discovery instant as proof of publication.

**Repository contracts for the next module.** Each transactional operation takes one checked-out pg client. No HTTP or sleeps inside transactions. Use bind parameters, explicit projections, bounded cursor pages and stable tie-breaks. Release the client in finally. Expected outcomes include conflict on stale revision or occupied slot, denied ownership, exhausted budget, stale fence and unavailable storage. Map SQLSTATE 23505/23503/23514 to typed conflicts or invalid input without disclosing row values. Retry a complete idempotent transaction only for 40001 or 40P01, at most twice inside its original deadline. Never retry an uncertain external action.

- readRegistry(client) returns revision and verified eligible aggregates in a coherent snapshot. updateSource(client, id, expectedVersion, changes) locks the singleton first and updates children, source version and revision atomically. A removed prefix stays removed across restarts.
- claimRun(client, profileId, snapshot, occurrence) commits a slot, optional occurrence and unique dispatch generation together. A duplicate schedule instant must remain a no-op after run completion.
- reserve(client, executionOwner, fence, operation, bounds) returns an attempt ID and permits or a safe refusal. Enforce exactly one typed execution owner. Check route, category, connection, endpoint, credential version and any verified keyless exception. Use composite keys and explicit null tests. Deduplicate shared parent scopes. Intersect every applicable dimension with reported remaining less uncovered liabilities. Use exact numeric units. Reserve the local counters, all windows, attempt and capacity in one transaction. The search counter never exceeds 300.
- dispatch(client, attemptId, fence) rechecks versions, deadlines, revocation and cancellation before RESERVED becomes DISPATCHED. Release the client before I/O. settle(client, attemptId, evidenceVersion, outcome) consumes each attempt/window debit once. A crash after dispatch leaves UNKNOWN usage charged until reliable reconciliation. Only proven abandoned holds are releasable. Never refund local attempt counters. Fence permit release and preserve unresolved remote work.
- commitBatch(client, fence, stream, batch, hits) persists one accepted completion per logical slot. A new stream generation has a new cursor namespace and the same operation budget. Order normalized URLs, upsert chunks of 100–500 and commit observations, memberships, novelty and counts together. Preserve an independent delivery intent with a confirmed recipient and immutable verified artifact checksum. UNKNOWN acceptance never triggers blind resend.

**Lock order.** Acquire applicable registry and source rows, owner and occurrence, lease, operation budget, settings and connection, quota parents then windows, keys, checkpoint, URLs and hits. Sort stable IDs within a class. Lock the parent before creating a missing window. Recheck DB time and token after waiting. Bound the API pool to four with 2 s acquisition and statement limits. Use two independent disposable clients for races. Index history by profile and descending start/id, events by run/time/id, selective due work, priority, windows and streams. Check plans and write costs before claiming PERF-004. Indexed lookups target O(log n + returned rows), page ordering O(n log n) and bounded memory per page.

**Compatibility.** Keep preset and schedule identity separate from profile, preserve query and batch provenance, versioned settings and owner-wide uniqueness. Future preset links, manual URL annotations, bounded probes, pinned queries and override fields require new migrations and approval. No speculative Part L tables.

Planning outline only. [Task index](development_plan.md) and [original design](../MASTER_DEVELOPMENT/architecture.md) govern every module. Before coding each module complete its section with IDs, owner and dependencies, request/response Zod and errors, route and auth, service/repository signatures, SQL and indexes, transaction order, normal/failure sequences, complexity, byte/time bounds, abort and retry lifecycle, redaction, cache invalidation, test commands, measured evidence and HLD impact.

## 1.1–3.1 • Foundation, storage and dispatch

### SESSION-024 • MOD-01.03 • TASK-014 • TEST-014

SESSION-025 • After logout the mounted page suppresses cached restoration until an explicit current sign-in succeeds with an unexpired session. Failed authentication keeps this lock. A full reload creates a new page and checks the server cookie. Only confirmed server logout, expiry, replacement or restart proves revocation.

Cap unused challenges at 64, evict oldest first and consume each before authentication. Reject overlapping verification with HTTP 409. Conceal content on cached navigation and recheck after pending authentication settles. Clear the query cache on lock.

Owner approved local implementation only from 3ed9cee709911ef1c6da0c126aaa86c3d1187ab6. Main writer plus independent review and security review. Risky. Scope is access middleware, API startup, login UI and HTTP client, synthetic tests, smoke fixtures, architecture and tracking docs. Owner controls .env.example and shared/types additions. No business schema, real provider, provisioning, hook, prior evaluator or external publication changes. Revert only the local module diff if needed and keep any unprotected service offline.

DEC-007 • Single local API instance. JOB_FINDER_PASSCODE is a server-only environment input, 16–256 characters, nonblank. No default, provider key or persistent plaintext. Derive a salted scrypt verifier once at startup and compare fixed 32-byte results with timingSafeEqual. One opaque 32-byte random session, store only its digest with independent CSRF value and eight-hour absolute deadline. Constant space, no sliding renewal. Successful login replaces any earlier session. Logout and restart revoke it. Rotate the passcode by replacing the local environment value and restarting. No shared session signing key needed. Redis or database sessions would add durable state and external failure modes. Revisit before multi-instance deployment.

GET /api/auth/challenge sets a five-minute HttpOnly pre-login cookie and returns the challenge in a no-store envelope. POST /api/auth/login requires exact ALLOWED_ORIGIN, JSON, challenge cookie and matching X-CSRF-Token. Limit to five attempts per IP per 15 minutes. GET /api/auth/session returns only the authenticated CSRF token and expiry. POST /api/auth/logout requires that token and origin and invalidates the session. Responses use shared Zod envelopes. Cookies are host-only, HttpOnly, SameSite Strict, Path /, Secure over HTTPS. Loopback HTTP only in development. Never trust forwarded headers. No proxy deployment enabled.

Except minimal GET health/readiness and the login handshake, deny requests without valid session before handlers including downloads and Settings. All unsafe methods require exact Origin and synchronizer token. Use 400 malformed, 401 unauthorized, 403 denied, 429 throttled. Owner principal is server-assigned. No repositories or artifacts exist yet. The UI checks the session before mounting the shell, clears query state on exit and handles 401, expiry and refocus. No browser credential persistence. Verify startup failure, login failure, throttling, cookie flags, anonymous access, forged forwarding, CSRF, rotation, expiry, logout, redaction and cache invalidation.

### SESSION-020 • MOD-01.02 • TASK-012–013

Owner approved local implementation. Main only, risky due to CI and governance. Trusted base 817756b338f8bf3799984504316596d541a54a83. Scope covers formatting, package scripts and lock, test fixtures, README, docs, trackers and an owner-reviewed patch for .gitignore, .github/workflows/ci.yml, new scripts/governance and tests/governance files. Preserve existing evaluator files, historical checks, hooks, originals and shared contracts. No further Git publication. Roll back only local Module 1.2 diffs after review.

HLD unchanged. TEST-012 retains strict TypeScript, ESLint, shared Zod envelopes, clean installs and builds. Test mask display and transport failure with synthetic bounded data only. TEST-013 reads canonical UTF-8 Markdown and approved planning tables, checks references and active evidence, computes distinct task totals, and rejects inconsistent gates and stale handoff. Reject malformed rows rather than silently skipping a task. No mutation, network or application runtime in tracking validation. Use bounded inputs and deterministic diagnostics. Use isolated local Docker Compose on an ephemeral CI runner for the existing PostgreSQL and Redis recovery tests. Grant read-only repository access and no deployment credentials. Review independently before promotion.

### SESSION-019 • MOD-01.01 integration

The owner installed .node-version, shared/package.json, shared/tsconfig.json, shared/types/index.ts and backend/migrations/001_schema_migrations.sql. Reverse check and SHA-256 matched SESSION-018. Both applications depend on @job/shared 0.1.0 and parse health and error envelopes with the same Zod schemas. The API also validates readiness. The browser uses a loopback API origin and a fixed safe message for transport failures. TEST-011 exercises both outcomes against a real ephemeral listener. The runtime cannot access the migration ledger. See [verification](testing.md).

### SESSION-018 • DEC-015 verification

Main owns the root script and tests/foundation additions for TEST-007–011. Base 1a40c8e plus SESSION-017 local work. Preserve the hooks, frozen checks and original sources. Owner installation is required for the five new protected files in module-1.1-owner-review.patch. Withdraw that proposal if rejected. No policy or HLD change. Only approved owner edits can replace protected contracts.

Use a unique Compose project, local 5433/6380, random fixture passwords and a restricted job_runtime login distinct from the ledger owner. Never use production credentials. Test replay, checksum rejection, transaction rollback, dependency failure and recovery. Allow only expected socket destinations in the API smoke process. Measure loop lag p95/p99 and memory on a bounded local sample. Revert unverified changes by reviewed file diff. Keep Git publication separate.

### SESSION-017 • MOD-01.01 • TASK-007–011 / TEST-007–011

Main owns the three npm workspaces, root lock, Compose, tests and documentation on feature/ph01-initialize from 1a40c8e. REQ-001, PERF-003/004, DEPLOY-001, SP-001/012. HLD unchanged. Only the foundation paths in the SESSION-015 plan are eligible. Exclude worker, provider implementations, business schema, access features and governance. Rollback by reviewed reversal of foundation changes, retaining volumes and owner documents.

Node 26 ESM, shared types, React shell and Express API start independently. Browser GET /api/health via Axios with a 3 s timeout and no retry. Validate success/message/data or success=false/message/errorCode with Zod. Show fixed safe text on failure. No persisted client cache. Seven routes share navigation. Local loopback only until access control. No search connections, secrets or dispatch on startup.

createApp(ready) returns Express. Generate request UUID, allow exact local origin, throttle 120 requests/minute/IP, limit JSON to 16 KiB. Log only ID, method, status and duration. GET /api/health returns 200 with status ok. GET /api/health/ready runs SELECT 1 then PING, returns 200 ready or generic 503 NOT_READY. Never cache health. Other errors include 400, 403, 404, 413, 429 and sanitized 500. Measure event loop delay in bounded windows. Reject invalid local URLs, ports and unsafe limits before binding. Close server and clients on termination.

pg pool max 4, 2 s acquisition and statement limits. One Redis client with bounded connect/command and no offline queue. Constant work per probe. Migrations use a dedicated transaction, advisory lock before ledger creation, filename primary key and SHA-256 digest. Read sorted numbered SQL once per file, skip matching entries, abort drift or SQL failure, rollback then release. Linear in script bytes. No automatic migration at API startup.

Verify workspace engines and clean npm ci, navigation, safe errors, failed startup, headers, rate and body limits, dependency outage, real isolated migration replay, builds and independent smoke. Record observed timings separately. No live provider calls. Require independent reviews before verification.

Use shared DTOs and HTTP status with success/message/data or failure success=false, message, errorCode, optional safe details and request ID. GET /api/health minimal, /api/health/ready checks DB then Redis as introduced. Protect /api/system/status, return safe setup counts, no keys. Validate env names only. Use loopback until protected. §1.3 fixed-length constant-time verification, revocable expiring cookie, exact origin and CSRF. Confirm session design before implementation.

Numbered transactional forward SQL and schema_migrations. Create registry parents before dependent FKs. Enforce profile ownership, single active resume and partial unique PENDING/RUNNING run per profile. Use timestamptz, stable history cursor (profile_id, started_at DESC, id DESC), event (run_id, at, id), selective due and eligibility indexes, logical slot, native generation, batch and observation uniqueness. Seed test DB, compare EXPLAIN (ANALYZE, BUFFERS) before and after indexes, include write cost. No N+1 or secret list projections.

Proposed shared lock order for applicable rows only, to validate under concurrency in PH-02. Registry singleton first, source/version rows in stable ID order, owner and schedule occurrence, run or delivery lease, logical budget, settings/connection, quota parents and windows then keys in ID order, query/page, normalized URL order and hits. Verify token and deadline again on write. Short bounded transactions, rollback and release on timeout, bounded idempotent deadlock retry. No network or sleep under lock.

## 4.1–7.1 • Inputs and generation

- §13 lock revision, compare expected version, validate parent and children, bump both atomically. Return 400 invalid, 404 absent, 409 stale/duplicate, 503 unavailable. Invalidate affected verification on rule edits. Archive disables and restricts deletion. Restore disabled. Capture coherent eligible source children in repeatable snapshot.
- §§11–12 trim and deduplicate lists, require valid IANA zone, selected types and exclusions before inferred vocabulary. Optional PDF/DOCX/TXT up to about 5 MB. Check signatures, archive expansion and UTF-8. Isolate parsing, reject scans, hash, activate only after extraction succeeds, keep previous on failure. No original binary by default. Confirm address and destination-specific context separately.
- §§15.1–15.2 maintain immutable connection identity, same-connection composite key mapping and versions. DB eligibility overrides caches, publish IDs after commit and reconcile every 30 s. Non-search bootstrap only absent DB configuration, retain tombstones and non-secret counters. Snapshot LLM route order and exact models, check live revocation, consent, version, quota and verified price each attempt. Within route use ascending key priority then ID. No cross-host key reuse.
- Distinguish confirmed invalid credentials from permission, model or account restrictions. Never rotate on bad input. Honor later Retry-After or reset, otherwise estimated backoff. Jitter transient timeout/5xx at most twice, validation at most twice, within one persisted proposed six attempts per operation across restarts. Proposed separate 30 each per draft and run. No hidden retries. Reconcile due enabled cooldowns each minute UTC, startup and selection, never enable invalid/disabled keys. One probe lease, recover priority next request.
- §14 per source deterministic baseline plus consented enrichment. Supply 2–3 compatible examples, strict searches array of website/query, schema then verified JSON mode or prompt JSON. No tools. Apply F1–F7 and validator, one exact approved prefix, grouped uppercase OR, balanced syntax, at most five negatives, about 30 words, no URL/date/fractional years. At most one whole-year angle per site. Record strategy, prefix, exact text, LLM/DETERMINISTIC/FALLBACK, versions, requested/reported model, route and key ID, safe usage or unknown. Prefer deterministic fallback immediately.

## 8.1–12.1 • Durable runner

```mermaid
sequenceDiagram
 participant U as Owner or scheduler
 participant A as Submission service
 participant D as PostgreSQL
 participant W as Dispatcher and worker
 participant P as Provider
 U->>A: Manual, approved draft or due occurrence
 A->>D: Check revision, freeze plan, claim slot and save intent
 D-->>A: Commit before 202
 W->>D: Reconcile intent and enqueue stable generation
 W->>D: Conditional claim with monotonic token
 W->>D: Duplicate claim loses and exits
 W->>D: Check lease, quota and cap, reserve then mark dispatch
 W->>P: Bounded call outside transaction
 alt Normal response
 P-->>W: Page
 W->>D: Fence, commit hits, counters and page
 else Throttle with no eligible work
 W->>D: Save deadline and wake intent, release lease
 W->>D: Due or early wake rechecks eligibility and claims once
 else Crash after dispatch
 W->>D: New token after expiry, charge UNKNOWN, resume unfinished
 else Cancel during call
 U->>D: Revoke via protected service and cancel future work
 W->>D: Stale response rejected
 end
```

```mermaid
stateDiagram-v2
 [*] --> DRAFT: preview
 DRAFT --> CANCELLED: expire or cancel
 DRAFT --> PENDING: explicit approval
 [*] --> PENDING: direct or scheduled
 PENDING --> RUNNING: claim
 PENDING --> CANCELLED
 state RUNNING {
 [*] --> EXECUTING
 EXECUTING --> WAITING_FOR_KEY: recoverable only
 WAITING_FOR_KEY --> EXECUTING: recheck and claim
 EXECUTING --> EXECUTING: fenced recovery
 }
 RUNNING --> CANCELLED
 RUNNING --> COMPLETED
 RUNNING --> PARTIAL
 RUNNING --> FAILED
```

POST /api/search-runs commits before returning ID. GET /api/search-runs/:id returns real stage, substate, retry time, budgets, events and counts. Protect cancel/retry POSTs. DRAFT uses separate lease and proposed 24 h expiry, no active slot or search dispatch. Lock registry on approval and reuse approved subset, require review on revision change. No eligible source blocks submission. Stages follow §10 through DONE. Proposed heartbeat 10 s, lease 60 s using DB time, run 120 min including cumulative 30 min key wait. No lease in wait. Resume at earlier reset/deadline or on key change. Skip permanent failures promptly. Terminal duplicate is inert. Retry creates linked run inheriting results, checkpoints and budgets. New search alone resets allowance.

1. Estimate sum of query × page limits, confirm manual excess without raising cap. Reserve proposed 10% retry share inside cap. Fair first page per source, then variants and strategies, then productive deeper pages. Rotate scheduled starting order. One sequential stream per query. Stop on empty, two consecutive pages without valid URLs, limit or terminal condition. Continue unrelated work.
2. Persist RESERVED before dispatch, then DISPATCHED, RESPONSE_PERSISTED, FAILED or UNKNOWN. Check cancellation before admission/reservation, abort supported I/O, release proven local capacity in finally and retain remote uncertainty per §15.3.5. Never refund ambiguity. Bound bytes, sockets and deadlines. Resume only unfinished pages.
3. Parse HTTP(S) once. Reject credentials, redirects, wrong host or slash boundary, landing pages, exclusions or missing safe inclusion. Lowercase scheme/host, remove fragment and default port, preserve case-sensitive path, identity and unknown parameters. Only remove proven tracking. Expected O(n) per bounded page with Set, O(unique) space. Batch 100–500 parameterized upserts in one atomic page commit including profile URL novelty, run and query hits, counters and checkpoint.
4. Snapshot-local date YYYY-MM-DD_Jobs.xlsx with collision suffix. ALL, NEW_ONLY or NEW_FIRST, every eligible snapshot sheet including empty note. Unique sanitized names ≤31 characters. Job URL hyperlinks first, optional literal metadata. Stream bounded rows where supported. Reopen, check size, sheets, counts, membership and links. ArtifactStore putVerified/open/exists/delete/reconcile uses same-volume atomic publication or transactional bounded bytes plus SHA-256. Download by authorized ID.
5. All planned work including normal early stops and zero URLs plus verified workbook yields COMPLETED. Incomplete with usable URLs or verified output yields PARTIAL, otherwise FAILED. Preserve reason including BUDGET_EXHAUSTED. Cancellation retains data, schedules nothing. Finalize and create eligible mail intent together, freeing search slot. Independent lease, confirmation and immutable checksum. PENDING to SENDING to ACCEPTED, FAILED or UNKNOWN. Receipt/bounce needs evidence. Reconcile ambiguity within verified idempotency window, otherwise require explicit warned resend. Mail never reruns search.

## 13.1–17.2 • Read models and operations

Poll active only every 2–5 s without overlap, pause hidden, refresh on focus, stop on unmount/terminal. Keyset pages and targeted invalidation. Use committed counters, separate artifact and delivery. Daily schedule replaces stable scheduler. Unique schedule ID and UTC instant claimed with run, preserve local time/version. Asia/Kolkata default, DST gap next valid time and overlap first instant. Record SKIPPED_ACTIVE or no-source skip, at most one optional catch-up within six hours. Independent recovery continues. Review [security](security.md), [performance](performance.md) and §§29–33 for integrated tests, shutdown, migration, deployment, backup and runbook. Keep future presets subordinate to owner, preserve observation and occurrence IDs and resolve future defaults before snapshot. No Part L tables now.

## REV-005 execution boundary

[§15.3 Search Providers](../MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md) §§15.3.2–8 owns schema, APIs and lifecycle. PH-02 extends provider_keys with exclusive typed ownership, immutable credential version and composite lookup. search_provider_connections owns adapter identity, destination binding and verified mode evidence. search_settings owns provider policy. provider_quota_scopes links to typed memberships, windows and unique attempt debits. FKs exclude mismatched owners even on direct inserts. Null search key requires verified keyless auth. Rotation fences outstanding health updates. Scope the single key pool, never share raw credentials across services.

1. Resolve intent and immutable operation ID. Intersect adapter, verified and enabled features. Sort eligible connections then keys by ascending priority and ID. Use typed projections for Settings and explicit version conflicts. Recheck after lock acquisition.
2. In the shared lock order reserve run, operation, window and capacity together. Record RESERVED and compare-and-set DISPATCHED under the active fence before a single bounded action. Release DB client first. Never transmit secrets through query parameters. Reject any endpoint revision mismatch. UNKNOWN retains uncertain usage. Settle actual use once by unique debit and receipt. Never refund the conservative run counter.
3. Persist SUBMIT reference before delayed POLL or FETCH. Recover by generation and fence, never submit blindly. Cancellation prevents run actions. Separately authorized remote cleanup has a typed maintenance owner and also debits the original budgets. Otherwise quarantine. Use WAITING_FOR_KEY only for recoverable exhaustion after all eligible alternatives fail. Preserve elapsed waiting across wakeups.
4. Commit normalized query_url_hits by native batch, one run_url_hits membership per URL and search_page_checkpoints atomically. Persist the real connection revision and sanitized request digest. No continuation crosses incompatible bindings. Every duplicate retains attribution. Return §10 progress with separately labeled coverage and consumption.
5. API family /api/search-providers supports redacted list and detail, versioned settings and key actions, usage and explicitly confirmed tests. No runtime actions from ordinary edits. PH-06 checks configuration offline. PH-08 connects the typed adapter and isolated test authorization. PH-12 verifies real runner integration with mocks.
