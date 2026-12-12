# Critical low-level contracts

Planning outline only. [Task index](development_plan.md) and [original design](../MASTER_DEVELOPMENT/architecture.md) govern every module. Before coding each module complete its section with IDs, owner and dependencies, request/response Zod and errors, route and auth, service/repository signatures, SQL and indexes, transaction order, normal/failure sequences, complexity, byte/time bounds, abort and retry lifecycle, redaction, cache invalidation, test commands, measured evidence and HLD impact.

## 1.1–3.1 • Foundation, storage and dispatch

Use shared DTOs and HTTP status with success/message/data or failure success=false, message, errorCode, optional safe details and request ID. GET /api/health minimal, /api/health/ready checks DB then Redis as introduced. Protect /api/system/status, return safe setup counts, no keys. Validate env names only. Use loopback until protected. §1.3 fixed-length constant-time verification, revocable expiring cookie, exact origin and CSRF. Confirm session design before implementation.

Numbered transactional forward SQL and schema_migrations. Create registry parents before dependent FKs. Enforce profile ownership, single active resume and partial unique PENDING/RUNNING run per profile. Use timestamptz, stable history cursor (profile_id, started_at DESC, id DESC), event (run_id, at, id), selective due and eligibility indexes, query/page and observation uniqueness. Seed test DB, compare EXPLAIN (ANALYZE, BUFFERS) before and after indexes, include write cost. No N+1 or secret list projections.

Proposed shared lock order for applicable rows only, to validate under concurrency in PH-02. Registry singleton first, source/version rows in stable ID order, owner and schedule occurrence, run or delivery lease, logical budget, quota scopes then keys in ID order, query/page, normalized URL order and hits. Verify token and deadline again on write. Short bounded transactions, rollback and release on timeout, bounded idempotent deadlock retry. No network or sleep under lock.

## 4.1–7.1 • Inputs and generation

- §13 lock revision, compare expected version, validate parent and children, bump both atomically. Return 400 invalid, 404 absent, 409 stale/duplicate, 503 unavailable. Invalidate affected verification on rule edits. Archive disables and restricts deletion. Restore disabled. Capture coherent eligible source children in repeatable snapshot.
- §§11–12 trim and deduplicate lists, require valid IANA zone, selected types and exclusions before inferred vocabulary. Optional PDF/DOCX/TXT up to about 5 MB. Check signatures, archive expansion and UTF-8. Isolate parsing, reject scans, hash, activate only after extraction succeeds, keep previous on failure. No original binary by default. Confirm address and destination-specific context separately.
- §§15.1–15.2 maintain immutable connection identity, same-connection composite key mapping and versions. DB eligibility overrides caches, publish IDs after commit and reconcile every 30 s. Bootstrap only absent DB configuration, retain tombstones and non-secret counters. Snapshot route order and exact models, check live revocation, consent, version, quota and verified price each attempt. Within route use ascending key priority then ID. No cross-host key reuse.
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
2. Persist RESERVED before dispatch, then DISPATCHED, RESPONSE_PERSISTED, FAILED or UNKNOWN. Check cancellation before admission/reservation, abort supported I/O, release permits in finally. Never refund ambiguity. Bound bytes, sockets and deadlines. Resume only unfinished pages.
3. Parse HTTP(S) once. Reject credentials, redirects, wrong host or slash boundary, landing pages, exclusions or missing safe inclusion. Lowercase scheme/host, remove fragment and default port, preserve case-sensitive path, identity and unknown parameters. Only remove proven tracking. Expected O(n) per bounded page with Set, O(unique) space. Batch 100–500 parameterized upserts in one atomic page commit including profile URL novelty, run and query hits, counters and checkpoint.
4. Snapshot-local date YYYY-MM-DD_Jobs.xlsx with collision suffix. ALL, NEW_ONLY or NEW_FIRST, every eligible snapshot sheet including empty note. Unique sanitized names ≤31 characters. Job URL hyperlinks first, optional literal metadata. Stream bounded rows where supported. Reopen, check size, sheets, counts, membership and links. ArtifactStore putVerified/open/exists/delete/reconcile uses same-volume atomic publication or transactional bounded bytes plus SHA-256. Download by authorized ID.
5. All planned work including normal early stops and zero URLs plus verified workbook yields COMPLETED. Incomplete with usable URLs or verified output yields PARTIAL, otherwise FAILED. Preserve reason including BUDGET_EXHAUSTED. Cancellation retains data, schedules nothing. Finalize and create eligible mail intent together, freeing search slot. Independent lease, confirmation and immutable checksum. PENDING to SENDING to ACCEPTED, FAILED or UNKNOWN. Receipt/bounce needs evidence. Reconcile ambiguity within verified idempotency window, otherwise require explicit warned resend. Mail never reruns search.

## 13.1–17.2 • Read models and operations

Poll active only every 2–5 s without overlap, pause hidden, refresh on focus, stop on unmount/terminal. Keyset pages and targeted invalidation. Use committed counters, separate artifact and delivery. Daily schedule replaces stable scheduler. Unique schedule ID and UTC instant claimed with run, preserve local time/version. Asia/Kolkata default, DST gap next valid time and overlap first instant. Record SKIPPED_ACTIVE or no-source skip, at most one optional catch-up within six hours. Independent recovery continues. Review [security](security.md), [performance](performance.md) and §§29–33 for integrated tests, shutdown, migration, deployment, backup and runbook. Keep future presets subordinate to owner, preserve observation and occurrence IDs and resolve future defaults before snapshot. No Part L tables now.
