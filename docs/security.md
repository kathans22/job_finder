# Threat model and verification matrix

## MOD-04.01 • Website editor isolation

A new session proof remounts the workspace and clears its query cache. Website reads and writes use abort signals. Logout, expiry and replacement discard private drafts, examples and late results. The client displays allowlisted failure codes as fixed text. The editor sends examples only to local validation. It never renders them as links or executes owner patterns. The headless test blocks page requests outside two numeric loopback origins and disables service workers. Its scope is the tested pages, without system-wide traffic monitoring.

## MOD-04.01 • SESSION-047 transport verification

BLK-021 resolved without changing the guard. Before correction Windows Node 26.15.1 returned an empty string for the Redis peer and undefined for its port at connect and first response. The missing-data branch required undefined for both. An ephemeral loopback responder reproduced the issue with pre-connect TCP_NODELAY alone. Two alternating ioredis 5.11.1 pairs confirmed the exact peer on each deferred connection, still present after enabling the option. The Windows API client now enables it on connect. Worker clients, socket allowlists, DNS rules, timeouts, queue and credential controls remain unchanged.

After diagnostic removal the original website-api.mjs SHA-256 was B8B630A55B18E8A76973AD93BA717E995093275B94D5F0C9405A62015408D36F. Both focused runs and the first full run observed all 233 API, 16 database and one Redis targets with exact loopback peers and no missing-metadata fallback. This covers instrumented Node TCP during TEST-020. It is not an OS-wide traffic audit. Offline policy cases also check fetch and DNS, with synthetic providers only. No live qualification.

## MOD-04.01 • SESSION-046 socket diagnostics

PH-04 • Focused node tests/foundation/isolated.mjs --database-only --registry-diagnostics exited 1. Redis at first data was classified missing while remoteAddress was not undefined. This identifies the rejected fallback predicate. No actual address logged or inferred. Automatic approval review rejected isolated verification with the proposed Windows OS peer fallback because changing accepted evidence could weaken the frozen assertion. Removed both the proposal and diagnostic edits and compared the restored test with its entry text. No performance repeat or new application acceptance.

## MOD-04.01 • SESSION-043 network evidence

The fixture temporarily guards TCP connects before resolution and checks each actual target, socket publication and peer. It restores the original method in finally. The diagnostic and retest identified 233 API, 16 PostgreSQL and one Redis target on loopback. Redis lacked address metadata at connect and first data. A parallel Windows check filtered established Redis connections by the isolated Node process. All 13 matching observations in 503 samples were local. These are repeated observations of the connection, not distinct connections.

The aggregate assertion at tests/foundation/website-api.mjs:143 still failed. It combines multiple conditions, including publication order and peer port checks. Both reviews withheld clearance. Preserve fail-closed behavior and isolate the failing predicate before acceptance. No evidence here authorizes live traffic.

## MOD-04.01 • SESSION-042 blocked network verification

The service now limits the entire compiled policy evaluation to 80 rule tests. The focused suite rejects the 81st evaluation, unrelated prefix paths and exhausted fixture decisions. The API fixture explicitly selects the owner cookie, rejecting cleared or ambiguous values. The latest run reached the postcondition after testing missing, replaced and expired sessions, invalid origins and CSRF. Earlier isolated tests found no additional provider attempts, debits, intents or runs.

BLK-021 remains open. The process-wide net.client.socket observer counted at least one connected socket outside three literal address strings. It also counts absent address metadata. No classification was recorded. This does not determine whether an external connection occurred. Require transport attribution and loopback-only retest before acceptance. Keep destinations, raw examples and credentials out of diagnostics.

## MOD-04.01 • SESSION-040 partial verification

The offline matcher uses RE2JS 2.13.1 with precompile bounds, program and group caps. tldts 7.6.10 checks suffixes offline. TEST-020 focused synthetic checks passed for five policy cases covering seed expressions, malformed host and path boundaries, unsafe expressions, duplicate identity parameters and capability narrowing. Disposable SQL review denied fabricated, swapped and stale evidence. The reference binds configuration and revision only. Owner authorization, actual fixture outcome enforcement, CSRF, session cleanup, redaction and full integration remain pending.

TEST-020 and TEST-021 will exercise owner and CSRF enforcement, including offline validation, direct write denial, trusted SQL name resolution, child substitution, stale verification replay and log redaction. Require explicit approved result domains, raw and parsed URL checks, dot and slash boundaries and bounded linear matching. Country preferences cannot expand scope. Deny ambiguous paths and private targets without network access. Keep examples ephemeral. Test late responses after logout and rejection of forged evidence. Fixture review grants no live qualification. Residual risks include unreviewed matcher compatibility and the inability of offline syntax to prove actual DNS resolution.

## MOD-03.01 • SESSION-038 installed maintenance guard

BLK-018 resolved • The installed digest matched the reviewed patch. Contended settlement failed closed after deadline or independent lease expiry with unchanged accounting. A valid delayed settlement succeeded once. Evidence withdrawal after claim denied dispatch. Preserve the historical finding and the restriction to disposable databases.

TASK-019 • The operator route reuses the session, host, origin, rate limit and no-store checks. The restricted database function returns only aggregates. The browser keeps observations in component state and cancels the request on unmount or page changes. The disposable API restart rejected the old cookie. A fresh login observed the existing worker and stale maintenance separately.

Unauthorized, wrong-origin, wrong-host and missing CSRF samples left the protected observation, database and Redis counters at zero. Expiry and throttling blocked additional probes. The full signed-in UI check used only a generated login with loopback API and jsdom. It observed an offline worker, then cleared the indicator and query cache on sign-out. No session, login or fixture key was printed. No external provider was configured or contacted.

### SESSION-037 before installation

BLK-018 candidate • The maintenance operation remains locked through settlement. The new guard checks the original lease before accepting renewal, independently of the action lease. The disposable test confirmed lock contention with pg_blocking_pids. JF001 rejected expired claims, late settlement and independent lease expiry. Stale fences, invalid caps and wrong origins failed closed. A valid delayed settlement released one hold and replay failed. A foreign key prevented removal of the referenced authority. Independent text reviewers assessed the correction and supplied results. Confirm installed bytes and rerun before closure.

### SESSION-036 reproduction

BLK-018 • High. The installed 008 execution.transition accepted SETTLE after its independent maintenance authorization expired while waiting for a quota window. The action lease remained live. The final flow deadline check cannot establish maintenance authorization. The fixture deliberately rolled back and verified unchanged accounting. The risk is settlement or permit release without current authority. Keep the worker off persistent data. Require a post-wait check and negative deadline and lease cases plus a valid control before promotion. See tests/foundation/queue-recovery.mjs, maintenanceDeadline.

| Boundary | Threat | Control | Verification |
|---|---|---|---|
| Redis to worker | Forged or replayed job, cross-owner reference | Strict ID and generation, independent fixture enrollment, DB-derived action and owner, current epoch and lease, deny legacy bypass | TEST-018 PASS in isolated fixtures |
| Handoff and settlement | Missing receipt, hostile evidence or double release | Quarantine unresolved attempt, retain exposure, reject evidence substitution, release proven abandoned holds only once | TEST-095 and TEST-106 PH-03 cases PASS |
| Worker to owner UI | Disclosure, stale success or probes before authorization | Aggregate projection after session check, no-store, expire stale data, synthetic canaries in failed jobs, logs and caches | TEST-019 isolated API and jsdom PASS |

Require isolated service identity beyond port and DB name. No credential, endpoint, transport, live test or provider authorization. Independent security review of implemented controls remains mandatory.

SESSION-035 • The isolated candidate rejected helper execution, role assumption, public schema shadowing, table updates, wrong binding, old incarnation, stale fence and mismatched or oversized late evidence. The runtime function allowlist and absence of PUBLIC execution were checked on the candidate. The settlement rollback and forced-stop cases preserved the original liability. The reviewers assessed limited text packets, without independent execution. Recheck these on installation, including tag and cross-attempt substitution, changed binding during waits, Redis identity loss, maintenance deadline expiry under lock and canaries in failed jobs and telemetry. Use fixed public status messages. No trusted production receipt source is implemented.

## MOD-02.02 • TEST-017 privileges

| Principal | Allowed | Denied |
|---|---|---|
| Migration administrator | Install reviewed schema, grants and fixture setup separately | API service, normal repository tests or runtime fallback |
| job_repository_owner | NOLOGIN, no superuser, role creation, database creation or BYPASSRLS. Only named schema usage and required column, sequence and row operations | Ledger, credential material, runtime membership, arbitrary caller SQL and schema creation outside installation |
| job_runtime | Existing readiness and masked projection, explicit EXECUTE on approved typed routines and approved non-sensitive projections | Base-table grants, DDL, role switching, privileged helper calls, ciphertext, credential writes, raw diagnostics and arbitrary metadata |
| PUBLIC | No new application privilege | Schema creation and execution of all added private routines |

Use invoker permissions for safe projections where possible. For necessary privileged operations, use narrowly scoped functions with static qualified objects, non-writable trusted schema, fixed search path with pg_catalog first and pg_temp last. Revoke PUBLIC execution in the installation transaction and restrict future default grants for the creating role. Grant individual signatures. Inspect effective inherited rights. Confirm the deployment administrator can create or provision the restricted non-login role before rollout. Scope role provisioning across databases explicitly, fail closed on unexpected existing roles and keep fixture-only grants out of deployment. No implicit privilege escalation if unavailable.

The backend verifies the existing owner session before issuing an operation. The database trusts the backend role for that single installation, never a client-supplied identity or mutable pool setting. Resolve the current profile from trusted state. Scope historical reads to that authorized parent and derive child ownership through joins. Require matching run ID, token and lease for worker operations. Direct routine calls with forged parent IDs must fail. A compromised shared login can invoke granted operations, so this design provides no independent end-user authentication or multi-tenant isolation. Exclude credentials, sensitive resume text, protected continuation, raw provider output and artifact bytes from ordinary reads and telemetry.

Treat the service login as trusted infrastructure. Untrusted clients cannot connect directly. Keep material writes disabled until a separate vault review. Test direct access, forged parent, expired evidence, permission inheritance, object shadowing, pooled connection reuse and canary leakage.

SESSION-031 • The disposable 007 candidate rejected inherited owner membership, helper execution, direct profile, ledger and material reads, base writes and schema creation. Verified no public execution and a pinned search path on all 22 functions. Temporary object shadowing did not change the profile result. A synthetic canary was absent from mapped errors and stacks. The disconnect test terminated only its own disposable client. No credential handling, provider transport, external tracing or new HTTP endpoint was enabled.

## MOD-02.01 control matrix

| Boundary | Denial or invariant | Negative case | Evidence |
|---|---|---|---|
| Migration administration | No runtime DDL or ledger access, strict byte identity, atomic suffix | TEST-015 legacy bytes, tamper, missing file, interrupted upgrade and replay | PASS • SESSION-028 SQL fixture |
| Profile and source | No unrelated parent, child or URL reassignment, no second active run | TEST-015 conflicting owner and simultaneous slot claims | PASS • SESSION-028 SQL fixture |
| Provider | Explicit typed owner, immutable endpoint and version, no dummy key for keyless connections | TEST-016 and TEST-071 invalid combinations including NULL, insert and update | PASS • SESSION-028 SQL fixture |
| Projection | Return safe IDs, health, reasons, dates and at most last four. Exclude secret material, native tokens, raw responses, resume content and blobs | TEST-016 canary and restricted-role projection | PASS • SESSION-028 SQL fixture |
| Ledger | Unique attempt/window debit, monotonic settlement, scoped leases and no automatic refund for ambiguous work | TEST-088 last unit and permit, loser rollback and stale release | PASS • SESSION-028 SQL fixture |

Keep sensitive continuation and encryption material separate from public projections. No secret in an exception, trace, snapshot or outbox. Freeze the endpoint and category as part of credential identity. Explicitly deny unqualified keyless and paid settings, and preserve disabled defaults.

SESSION-028 checked restricted reads and effective grants including absence of administrator membership and view write privileges. Only synthetic metadata entered the view. A label is free text and the four-character limit alone cannot validate a suffix. Before allowing credential writes, screen labels, derive suffixes server-side, restrict projections to approved fields and verify synthetic secret exclusion from responses, telemetry and errors.

The unique encryption version and IV pair covers retained material only. Deleting ciphertext leaves non-secret version history and removes that uniqueness check for its old IV. Keep writes disabled until the vault writer independently prevents reuse. Require a fresh single-use data key per encryption, including retries and recovery, with the wrapped key in the protected envelope. Never reconstruct a deleted credential version. Require synthetic interrupted-write, retry, restore and deletion tests before activation. No vault or key handling runs here.

The administrator fixtures exercise schema constraints. SESSION-032 • TEST-017 passed on the installed 007 in both fresh and upgraded disposable databases. The restricted client exercised authorization, late revocation, multi-window reservation, settlement and delivery recipient rechecks. The two private helpers remained inaccessible. Independent security review cleared this database scope. Recheck end-to-end telemetry redaction and HTTP authorization at integration. No provider, queue, spending or live delivery authority follows from these results.

DEC-007 • Trust the local host and its services. Cookies are shared across ports on the same host. Keep untrusted services off the loopback host. Restart the API after suspected disclosure and replace the server-only passcode. The five-attempt limit also affects the owner and resets on API restart. No proxy or public deployment is approved.

SESSION-021 • MOD-01.02. TEST-012 checks that synthetic secret markers stay out of the rendered shell, API response and response headers. The CI definition uses pinned actions, read-only contents, no persisted checkout token and no provider credentials. Tracker input is local Markdown, never executed. Treat the resulting report as structural evidence only.

SESSION-019 • The real runner rolled back DDL after an injected insert failure. Replay preserved the ledger, runtime SELECT failed with 42501 and altered checksums stopped the runner. The API and client passed shared contract checks. Independent read-only code and security reviews found no outstanding material blockers for the trusted loopback scope. Reviewers inspected supplied code and evidence. Main executed the tests. Keep the service private. Authentication and CSRF remain outside this module.

SESSION-018 • API requires job_runtime. Isolated fixture denied CREATE TABLE with 42501. TCP guard in the synthetic child observed only expected loopback DB and Redis destinations. Docker lifecycle pinned to a checked local endpoint, remote context and override tests passed. Administrative ledger access separation still requires the SQL fixture. Reviewer requests for rollback and endpoint checks implemented, rollback execution and final review remain open.

SESSION-017 • Local-only partial evidence. Foreign Host and Origin, oversized JSON, invalid configuration, rate limit and synthetic log marker tests added. Loopback Redis assumes a trusted host. No public exposure, user data or production secrets allowed. Independent initial reviews identified validation, Host and smoke isolation issues. Changes require final review at integration. Access and CSRF remain MOD-01.03.

SEC-001, SEC-002, SEC-003 • §§7.2E,15.1–2,29,33. TEST-004 reviews this design. No deployed controls, residual acceptance or security test success is implied. Treat browser input, file contents, provider responses, model text, job metadata, queues and persisted snapshots as untrusted at use.

| Asset and boundary | Threat | Required control | Owner | Negative check | Result | Residual risk | Approval |
|---|---|---|---|---|---|---|---|
| Browser to API | Session theft or CSRF | Loopback locally, HTTPS elsewhere, exact origin, limited proxy trust, Helmet/CSP, constant-time passcode, throttling, expiring rotated HttpOnly SameSite cookie with Secure over TLS, revoke on logout, CSRF on mutations | 1.3 | TEST-014 expired, foreign origin, forged forwarding, anonymous download | PASS API and jsdom | Stolen client or unconfirmed logout | Restart API for immediate revocation. Native browser behavior unverified. |
| API to DB | Unauthorized resource or SQL injection | Owner through FKs, allowlisted Zod DTO and sort, parameterized SQL, private runtime role separate from migration, limits | 2.2 | TEST-017 foreign ID, fixed history ordering and rollback | PASS at repository boundary | Role misconfiguration | Verify HTTP input rejection at integration |
| Registry to parser | Lookalike URL, unsafe regex | Approved scopes, dot and slash boundaries, length/time limits and reviewed subset, never fetch | 4.1, 9.1 | TEST-020 and TEST-031 malformed and slow patterns | NOT_RUN | New board shapes | Pending |
| Upload to parser | Traversal, spoofing, zip expansion | Limit size and expansion, magic bytes, isolated bounded process, cleanup, no public originals | 5.2 | TEST-023 corrupt, renamed, oversize and timeout | NOT_RUN | Parser defects | Pending |
| Resume to model | PII or instruction injection | Local allowlist, review minimal fields, per destination consent, no raw resume, tools, identifiers or employers | 5.3, 7.1 | TEST-024 and TEST-027 contact and instruction canaries | NOT_RUN | Inference from rare skills | Pending |
| Key store to provider | Exfiltration or wrong secret | AES-256-GCM, fresh nonce, authenticated provider/ID/version, base64 32-byte key separate, last four only, no plaintext cache/queue, fail closed | 6.1 | TEST-025 tamper, rotate, delete and wrong key | NOT_RUN | Secret loss | Pending |
| Worker egress | SSRF, rebinding, key forwarding | Exact operator-approved HTTPS host/port/path, validate A/AAAA and connect to validated public address, block mapped/private/reserved/metadata, TLS verification, no redirects, URL credentials or custom headers, network allowlist | 6.1, 7.1 | TEST-025 and TEST-027 changed DNS, redirect and endpoint edit | NOT_RUN | Gateway upstream changes | Pending |
| Dispatch to billing | Concurrent cap bypass | Live eligibility, price freshness, atomic reservation, lease and quota scopes, no automatic paid fallback | 8.1, 12.1 | TEST-029 and TEST-037 race, stale token and unknown charge | NOT_RUN | Remote ambiguity | Pending |
| Store to owner | Formula injection, traversal or leak | Literal cells, verified links, ID-only download, authorization, no-store, checksum | 10.1 | TEST-033 and TEST-034 formula-like title, path and missing artifact | NOT_RUN | Spreadsheet client behavior | Pending |
| Mail boundary | Wrong recipient or duplicate | Reconfirm on change, verify immutable attachment, independent leased intent, reconcile UNKNOWN | 11.1 | TEST-035 changed address and dropped acknowledgement | NOT_RUN | Provider retention | Pending |
| History and logs | XSS or disclosure | Escape content, no dangerous HTML, safe errors, redact email, resume, keys, ciphertext, headers and query parameters, no private CDN caching | 13.1, 15.1 | TEST-039 and TEST-042 inspect synthetic markers across logs, UI and traces | NOT_RUN | Operational access | Pending |
| Deployment | Supply chain, open services, lost data | Lockfiles, non-root, private DB/Redis/diagnostics, ACL and TLS, encrypted backups | 15.2, 17.2 | TEST-043 and TEST-046 restore isolated DB, artifact checksum and decrypt | NOT_RUN | Host loss | Pending |

Only explicitly fixed operator-approved local gateway exceptions under §15.2.4. Destination edits require fresh authorization and credentials. Keep aggregate telemetry labels bounded, protect audits and cap logs. Revocation blocks new reservations. On leak stop outbound use and pushing, notify owner without values and rotate with approval. Back up versions separately, re-encrypt in controlled batches and verify restore before retiring old key.

Run deterministic security invariants in ordinary verification, separate isolated npm run verify:security campaign and npm audit, secret and image scans when supported. Exercise under load with synthetic data only, record reproducible commands, sanitized evidence, fixes and residual owner decisions. No public release before access gate and security review. Unresolved exploitable high/critical issues or broken invariants block release.

## REV-005 search threat extensions

[§15.3 Search Providers](../MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md) applies before transport, including tests. For each abuse case use synthetic secrets and capture sanitized negative evidence in PH-15 and PH-16.

| Threat | Control and test |
|---|---|
| Unauthorized edits, race or probe abuse | Session, owner, CSRF, expected revision, throttling and one-use scoped authorization. Race disablement and stale updates. TEST-075, 098, 110, 115 |
| Cross-route theft and replay | AES-256-GCM and composite binding including credential version. Mask output, rotate and fence, reject unrelated origins. TEST-071, 076, 113 |
| SSRF, DNS rebinding and redirects | Fixed methods, endpoint allowlist in DB and deployment, validated socket and TLS, no redirects. Deny metadata and private addresses except one approved internal service identity. TEST-112 |
| Hostile response and context leakage | Bound compressed and expanded input, parse schema, validate URL, minimize terms and redact errors. No full resume, response logging or cache without rights. TEST-101, 111, 114 |
| Cost abuse and outage amplification | Shared atomic windows, fail closed on stale evidence or uncertain cost, disable auto-charge, isolate queues and probes. TEST-088–098, 116–118 |

If compromised, disable binding and tests, fence outstanding work, revoke and rotate, preserve sanitized audit and uncertain debits, reverify rights and destination before controlled recovery. No relaxation of §29 retention or §33 security.
