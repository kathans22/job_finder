# Execution plan • v3.5 + REV-005

[§22](../MASTER_DEVELOPMENT/development/development_plan.md) governs sequential work. Each module depends on all preceding gates and separate owner authorization. Read the exact phase file including linked dependencies before every applicable layer. No module is created for discovery. This is a working decomposition of approved scope, never authorization. The phase files own detailed tasks, tests and exit criteria.

| Phase | Modules in order | Phase gate |
|---|---|---|
| [PH-00](../MASTER_DEVELOPMENT/development/phases/phase_00_discovery.md) | — | GATE-001 |
| [PH-01](../MASTER_DEVELOPMENT/development/phases/phase_01_foundation.md) | MOD-01.01, MOD-01.02, MOD-01.03 | GATE-002 |
| [PH-02](../MASTER_DEVELOPMENT/development/phases/phase_02_database.md) | MOD-02.01, MOD-02.02 | GATE-003 |
| [PH-03](../MASTER_DEVELOPMENT/development/phases/phase_03_queue_foundation.md) | MOD-03.01 | GATE-004 |
| [PH-04](../MASTER_DEVELOPMENT/development/phases/phase_04_website_management.md) | MOD-04.01 | GATE-005 |
| [PH-05](../MASTER_DEVELOPMENT/development/phases/phase_05_profile_resume.md) | MOD-05.01, MOD-05.02, MOD-05.03 | GATE-006 |
| [PH-06](../MASTER_DEVELOPMENT/development/phases/phase_06_credentials.md) | MOD-06.01 | GATE-007 |
| [PH-07](../MASTER_DEVELOPMENT/development/phases/phase_07_llm_query_generation.md) | MOD-07.01 | GATE-008 |
| [PH-08](../MASTER_DEVELOPMENT/development/phases/phase_08_search_execution.md) | MOD-08.01 | GATE-009 |
| [PH-09](../MASTER_DEVELOPMENT/development/phases/phase_09_url_processing.md) | MOD-09.01 | GATE-010 |
| [PH-10](../MASTER_DEVELOPMENT/development/phases/phase_10_excel.md) | MOD-10.01 | GATE-011 |
| [PH-11](../MASTER_DEVELOPMENT/development/phases/phase_11_email.md) | MOD-11.01 | GATE-012 |
| [PH-12](../MASTER_DEVELOPMENT/development/phases/phase_12_search_pipeline.md) | MOD-12.01 | GATE-013 |
| [PH-13](../MASTER_DEVELOPMENT/development/phases/phase_13_dashboard.md) | MOD-13.01, MOD-13.02 | GATE-014 |
| [PH-14](../MASTER_DEVELOPMENT/development/phases/phase_14_scheduler.md) | MOD-14.01 | GATE-015 |
| [PH-15](../MASTER_DEVELOPMENT/development/phases/phase_15_security_reliability.md) | MOD-15.01, MOD-15.02 | GATE-016 |
| [PH-16](../MASTER_DEVELOPMENT/development/phases/phase_16_e2e_testing.md) | MOD-16.01 | GATE-017 |
| [PH-17](../MASTER_DEVELOPMENT/development/phases/phase_17_deployment.md) | MOD-17.01, MOD-17.02 | GATE-018 |

## Mandatory task and test registry

Each named function is stable within its module and owns one mandatory task with one acceptance suite. F frontend, B backend, Q database, I integration/infrastructure, H deployment, D documentation. All include tests, docs, security and performance review per §§7.1–7.2,33.4. Omitted layers are N/A because the task changes no corresponding UI, service, persistence, external boundary or hosting. Discovery is documentation only. Module 1.3 uses volatile sessions per DEC-007 and requires no session table. Read §28 owner mappings in [requirements](requirements.md) in addition to focal IDs.

| Phase | Module | Function | TASK | Layers | Focus | Deliverable | TEST | Required evidence |
|---|---|---|---|---|---|---|---|---|
| PH-00 | — | Inventory | TASK-001 | D | REQ-001 | Check tree, originals, references, Git and machine | TEST-001 | Record hashes, versions and listener evidence |
| PH-00 | — | Scope | TASK-002 | D | GOV-002 | Map product and sequential execution | TEST-002 | Cover §4, §28, 25 modules and deferred boundaries |
| PH-00 | — | Design | TASK-003 | D | PERF-001 SEC-002 | Draw architecture and critical sequences | TEST-003 | Trace normal, wait, duplicate, crash and cancel |
| PH-00 | — | Evaluation | TASK-004 | D | PERF-007 SEC-003 | Plan benchmarks, threats and recovery | TEST-004 | Map §33 workloads and negative tests |
| PH-00 | — | Feasibility | TASK-005 | D | DEPLOY-001 QUERY-001 | Review services, hosting, risks and environment | TEST-005 | Link public evidence, limits, safe draft and capped experiment |
| PH-00 | — | Continuity | TASK-006 | D | GOV-001 GOV-003 GOV-004 GOV-005 GIT-001 | Establish workflow, ADRs and tracking | TEST-006 | Check IDs, counts, next action, decisions and authorization |
| PH-01 | MOD-01.01 | Toolchain | TASK-007 | I | REQ-001 | Confirm Active LTS, npm and portable workspace layout | TEST-007 | Check engines, lock and independent startup prerequisites |
| PH-01 | MOD-01.01 | Shell | TASK-008 | F | REQ-001 | Vite React TS, Tailwind, router, query client, Axios and seven destinations | TEST-008 | Start shell, check navigation, environment and error interceptor |
| PH-01 | MOD-01.01 | HTTP | TASK-009 | B | REQ-001 PERF-003 SP-012 | Express ESM, env Zod, IDs, redaction, headers, limits and health | TEST-009 | Check startup failure, health envelopes and loop lag |
| PH-01 | MOD-01.01 | Local services | TASK-010 | BIQ | DEPLOY-001 PERF-004 | Compose health and volumes, pg pool, migration runner and ledger | TEST-010 | Connect isolated DB, replay migration, verify readiness |
| PH-01 | MOD-01.01 | Foundation smoke | TASK-011 | FBIQ | REQ-001 | Exercise independent starts and TypeScript compilation | TEST-011 | Record all 1.1 checks and §23 resolution |
| PH-01 | MOD-01.02 | Standards | TASK-012 | FBI | REQ-001 | Lint, format, shared types, envelopes, ignores, scripts and README | TEST-012 | Clean setup, lint, types, tests and production builds |
| PH-01 | MOD-01.02 | Governance | TASK-013 | BI | GOV-005 GIT-008 | Implement §21.7 fixtures and CI with PostgreSQL and Redis | TEST-013 | Reject invalid ledgers and run both verify commands |
| PH-01 | MOD-01.03 | Access | TASK-014 | FB | SEC-001 SP-011 | Login, rotation, expiry, logout, CSRF, rate limits and protected routes | TEST-014 | Reject wrong origin, stale session, unauthorized API and downloads |
| PH-02 | MOD-02.01 | Entities | TASK-015 | Q | REQ-002 SOURCE-001 SOURCE-002 | Migrate §2.1 module tables, constraints, indexes and insert-only seeds | TEST-015 | Fresh install, FK, slot race, rollback and replay after edits |
| PH-02 | MOD-02.01 | Accounting | TASK-016 | Q | KEY-005 LLM-001 PIPE-005 SP-002 SP-004 SP-007 SP-009 | Migrate encrypted credential, route, scope, intent, attempt, occurrence and artifact relations | TEST-016 | Reject cross-connection keys and duplicate operations |
| PH-02 | MOD-02.02 | Repositories | TASK-017 | BQ | REQ-002 PERF-004 | Parameterized repositories, aggregate writes, atomic URL novelty and errors | TEST-017 | Isolated real DB CRUD, concurrent upsert, rollback and plans |
| PH-03 | MOD-03.01 | Worker | TASK-018 | BIQ | PIPE-005 PIPE-006 PIPE-007 DEPLOY-002 PERF-002 PERF-003 SP-007 SP-008 SP-009 | Queues, outbox, token, reconciliation and shutdown | TEST-018 | Crash between DB and enqueue, Redis loss, duplicate and stale worker |
| PH-03 | MOD-03.01 | Readiness | TASK-019 | FB | DEPLOY-002 | Expose heartbeat, lag and degraded states | TEST-019 | Offline worker visible, maintenance survives fixture scan |
| PH-04 | MOD-04.01 | Sources | TASK-020 | BQ | SOURCE-001 SOURCE-002 SOURCE-003 PERF-004 SP-003 | Implement §13 APIs, coherent snapshot, eligibility and safe offline validation | TEST-020 | Stale edit, child rollback, invalidation, two clients and restart |
| PH-04 | MOD-04.01 | Websites | TASK-021 | F | SOURCE-002 SOURCE-003 | Forms, scope rows, filters, local fixtures and evidence review | TEST-021 | 409 reload, archive and disabled restore, zero warning, no traffic |
| PH-05 | MOD-05.01 | Preferences | TASK-022 | FBQ | REQ-003 PRIV-001 SP-005 | Tag lists, exclusions, employment, experience, freshness, timezone and confirmed email | TEST-022 | Round trip, precedence, bounds and change invalidation |
| PH-05 | MOD-05.02 | Extraction | TASK-023 | FBQ | PRIV-001 PERF-003 PERF-005 | Bound uploads, extract and replace active text and hash | TEST-023 | PDF, DOCX, TXT, scanned, malformed, oversize and failed replacement |
| PH-05 | MOD-05.03 | Preview | TASK-024 | FBQ | PRIV-001 | Show extraction, candidate addresses, context approval and deletion | TEST-024 | Match preview, prevent unconfirmed use and contact leakage |
| PH-06 | MOD-06.01 | Settings | TASK-025 | FBQ | KEY-001 KEY-005 LLM-001 LLM-004 SP-001 SP-002 SP-003 SP-011 | Offline search management, encrypted CRUD, mapping, ordering, consent, endpoint and cost checks | TEST-025 | Masks, wrong key, rotation, version races and blocked destinations |
| PH-06 | MOD-06.01 | Admission | TASK-026 | BIQ | KEY-002 KEY-003 KEY-004 KEY-006 PERF-004 SP-004 SP-006 SP-007 SP-008 | Atomic selection, classifier, scopes, probe, cron and durable wake | TEST-026 | Fake clock, disabled race, lost message, shared cap and wait restart |
| PH-07 | MOD-07.01 | Generation | TASK-027 | BIQ | LLM-002 LLM-003 LLM-004 QUERY-001 QUERY-002 PERF-002 SP-005 | Native and compatible adapters, minimal prompt, F1–F7 and validator | TEST-027 | §14.1 examples and anti-examples, capability and routing failures |
| PH-07 | MOD-07.01 | Draft | TASK-028 | FBQ | QUERY-003 PIPE-002 | Preview, disable, warn, provenance and approval transaction | TEST-028 | Stale revision rejected, no regeneration, gated adapter checks |
| PH-08 | MOD-08.01 | Search | TASK-029 | BIQ | SEARCH-001 SEARCH-002 PERF-002 PERF-004 SP-001 SP-003 SP-004 SP-005 SP-006 SP-007 SP-009 SP-011 SP-012 | Qualify typed adapters separately under §15.3, reserve and pace, coverage barrier, fixture persistence | TEST-029 | Cap race, empty pages, 429, restart, benchmark and four separately authorized Google probes and adapter regressions |
| PH-08 | MOD-08.01 | Scan UI | TASK-030 | FB | SEARCH-002 | Display committed source, query, page, cost and error state | TEST-030 | Poll real status, show uncovered sites and stop at terminal |
| PH-09 | MOD-09.01 | Identity | TASK-031 | BQ | REQ-004 SOURCE-003 PERF-004 PERF-005 SP-010 | Validate, normalize, batch upsert and preserve query hits | TEST-031 | All sources, unknown parameters, replay and historical dedup |
| PH-09 | MOD-09.01 | Results | TASK-032 | FBI | REQ-004 SOURCE-003 | Grouped clickable URLs, counts and evidence review | TEST-032 | Capped approved real samples, accepted and rejected fixtures, owner decisions |
| PH-10 | MOD-10.01 | Workbook | TASK-033 | BIQ | EXPORT-001 PERF-003 PERF-005 SP-010 | Modes, local filename, sheets, links, literals and integrity | TEST-033 | Empty sheet, collision, timezone, membership and 5k load |
| PH-10 | MOD-10.01 | Publication | TASK-034 | FBIQ | EXPORT-001 DEPLOY-003 | Both stores, checksum, reconciliation, results and download by ID | TEST-034 | Crash, missing blob, traversal, capacity and retry without search |
| PH-11 | MOD-11.01 | Delivery | TASK-035 | FBIQ | EMAIL-001 PERF-005 SP-010 | Resend, HTML and text, independent fenced history and retry | TEST-035 | Confirmation, attachment limits, ambiguity and authorized manual send |
| PH-12 | MOD-12.01 | Submission | TASK-036 | FBQ | PIPE-001 PIPE-002 SOURCE-001 LLM-001 SP-005 | Effective snapshot, estimate, draft approval and 202 creation | TEST-036 | Slot race, stale preview, zero eligible and no preapproval spend |
| PH-12 | MOD-12.01 | Runner | TASK-037 | BIQ | PIPE-003 PIPE-004 PIPE-005 PIPE-006 PIPE-007 PIPE-008 LLM-003 PERF-002 PERF-003 SP-006 SP-007 SP-008 SP-009 | Integrate generation through artifact and separate email intent | TEST-037 | §10 transitions, live revocation, stale lease, crash before page commit and outcomes |
| PH-12 | MOD-12.01 | Controls | TASK-038 | FBQ | PIPE-003 PIPE-004 SEARCH-001 | Progress, cancel and linked retry with inherited budgets | TEST-038 | Wait cancellation, no repeat, UI load and manual workbook flow |
| PH-13 | MOD-13.01 | History | TASK-039 | FBQ | REQ-005 PERF-004 PERF-006 | Cursor pages, detail, events, download and retry | TEST-039 | Seeded plans, empty state, historical names and access |
| PH-13 | MOD-13.02 | Dashboard | TASK-040 | FBQ | REQ-005 PERF-006 SP-011 SP-012 | Readiness, last run, coverage, yield, key waits and actions | TEST-040 | Compare to DB, hidden tab, stale state and responsiveness |
| PH-14 | MOD-14.01 | Schedule | TASK-041 | FBIQ | SCHED-001 DEPLOY-002 SP-008 | Settings, replace daily trigger, unique UTC claim and missed policy | TEST-041 | DST, overlap, zero sources, duplicate after completion and independent recovery |
| PH-15 | MOD-15.01 | Hardening | TASK-042 | FBIQ | SEC-001 SEC-002 SEC-003 LLM-004 SP-002 SP-012 | Review §29, access, upload, egress, billing, dependency and log controls | TEST-042 | Audit and abuse matrix under load, resolve critical and high findings |
| PH-15 | MOD-15.02 | Recovery | TASK-043 | BIQ | OPS-001 PERF-007 SP-012 | Retention dry run, approved cleanup, restore and failure drills | TEST-043 | §31 matrix, shutdown, stress, soak and isolated decryption |
| PH-16 | MOD-16.01 | Journeys | TASK-044 | FBIQ | REQ-006 PERF-007 SP-010 | Automate 2–3 Playwright flows and manually check remaining journeys | TEST-044 | Production build, repeated discovery, schedule, failures and regression evidence |
| PH-17 | MOD-17.01 | Containers | TASK-045 | FBIQH | DEPLOY-001 DEPLOY-003 | Non-root images, Compose, shared volume and migrations | TEST-045 | Rebuild retains edits, mocked run and browser download |
| PH-17 | MOD-17.02 | Operations | TASK-046 | FBIQH | DEPLOY-001 DEPLOY-002 DEPLOY-003 SOURCE-003 OPS-001 PERF-001 PERF-007 SP-012 | Profiles, SPA, ingress, budgets, backups, README and runbook | TEST-046 | Chosen profile cold/warm, worker loss, persistence, HTTPS, restore and rollback |

## Exit rules

Per module require all linked tasks, original checks including manual/live gates where mandated, §23, §31 failures as applicable, §33.4 and §21 tracking. Each phase gate requires all constituent modules. Phase 00 uses documentation acceptance only. DEC-015 requires npm run verify in 1.1, then extension and rerun in 1.2. Missing mandatory evidence keeps the gate open. Approval is separate. Record Git variance and go no farther. Keep future work outside counts.

Phase 08 uses fixture persistence until Phase 09 observations integrate in Phase 12. Coordinate the read-only status dependency on §10 with the owner before Phase 08 if the Phase 12 route is absent. No early production page completion. Reserve approval for model checks in 07, four single-page checks in 08, per-source real verification in 09 and a confirmed live send in 11. No fixture substitutes for mandatory live results.

## Module 1.2 governance design

Under scripts/governance/ use lightweight Node scripts with repository module conventions. Markdown heading hierarchy and pipe tables here, in requirements and in the three §21 trackers define the schema. Trim cells, escape literal pipes, skip fences and separators. Parse IDs by column, split lists at commas or whitespace. Definitions are unique per namespace, repeated foreign keys are references. PH and GATE defined above, MOD belongs to one PH, function key is PH/MOD/name, TASK and TEST defined here. Requirements define domain IDs. Decision index defines DEC and business table BR. Progress defines SESSION, BLK, BUG, TD and REV as allocated. Preserve archives. Track one status per task in progress. Join by ID, never by position.

- validate-tracking checks paths, competing legacy trackers, required numbered sections, row widths, enums and duplicate definitions.
- validate-references checks dangling links including archived records, predecessor session, latest task, decision history and revision impacts.
- check-phase-gates requires current evidence and machine-checkable acceptance, dependent gates, explicit approval before advancing and invalidation on approved revisions. Allow real CI evidence links. Age alone cannot invalidate a result.
- generate-progress recalculates distinct active mandatory tasks and function/module/phase/overall summaries. Default compare only. Explicit write updates generated summaries only. Never promote tasks or grant approvals.

Root npm run verify:tracking must fail nonzero on inconsistency. Run read-only after lint, type checks, tests and builds in npm run verify and .github/workflows/ci.yml with isolated PostgreSQL and Redis. Fixtures cover valid data, duplicates, dangling IDs, wrong counts, skipped evidence, unauthorized advancement, deferred exclusion, revision invalidation, stale handoff and bad statuses. No provider, LLM, secret, network-dependent validation, commits or CI mutations. Structural success alone proves no runtime behavior.

## Provider work within the existing phases

Read [§15.3 Search Providers](../MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md) before every phase and include it in the next chat starter. Read the linked phase above and the mapped function and test contract immediately before working on each layer. All normal dependencies remain. No promotion on unknown integration. PH-02 must prove composite ownership and accounting, PH-03 fenced recovery and PH-06 offline management before PH-08. PH-09 and PH-12 own final observations and integration. PH-16 repeats the full offline matrix.

| Phase or module | Existing tasks | Required outcome | Implementation responsibilities | Acceptance and failure boundary |
|---|---|---|---|---|
| PH-00 | TASK-002–006 | Revalidate scope, ownership, recovery, account uncertainty and cost before any build | Map Settings, router and schema responsibilities in documents only | Trace all eight rows and 52 cases. Keep gate open for missing files |
| MOD-01.01 | TASK-007–011 | Separate typed adapter ports from application startup to avoid mandatory accounts | Shell links to Settings. API validates infrastructure with no provider env. DB and Redis readiness stay independent of keys | Start with zero connections and reject unsafe ceilings |
| MOD-01.02 | TASK-012–013 | Standardize bounded fixtures and redaction to prevent real traffic in CI | UI tests assert masks. Backend governs transport doubles. DB tests isolate owner data | Fail on unexpected network or canary disclosure |
| MOD-01.03 | TASK-014 | Guard configuration before any secret input | Protect Settings and test actions, enforce owner session CSRF and throttling on APIs, check ownership in repositories | Deny anonymous and cross-origin changes without writes |
| MOD-02.01 | TASK-015–016 | Add §15.3.2 constraints to make invalid bindings and duplicate debits impossible | Specify masked projections, implement typed migrations and ledger constraints, index scopes and streams | Reject cross-owner references and race the last unit in disposable DB |
| MOD-02.02 | TASK-017 | Centralize atomic admission to prevent overspend | Return safe reasons, backend uses one transaction service, DB locks parents before children | Race duplicate settlement and check stable lock order and query plans |
| MOD-03.01 | TASK-018–019 | Persist typed submit poll fetch wake and settlement jobs to survive outages | Expose degraded status, workers use stable IDs, store due generation fences and orphan references in DB | Lose Redis and restart after submission. No duplicate handoff |
| MOD-04.01 | TASK-020–021 | Preserve mandatory registry scope regardless of native filter quality | Show compatibility hints without live search, validate prefix and path offline, retain versioned registry limits | Reject sibling hosts and ambiguous paths with no network |
| MOD-05.01 | TASK-022 | Classify hard and soft preferences before intent generation | Show explicit choices, validate typed preference DTOs, save profile revision | Round-trip unknown and optional fields without inventing mandatory preferences |
| MOD-05.02 | TASK-023 | Prevent resume disclosure through the new channel | Keep upload UI separate, exclude binary and raw text from search DTO, retain protected storage boundaries | Inspect synthetic outbound DTO for resume canary |
| MOD-05.03 | TASK-024 | Limit discovery to approved terms | Preview chosen terms, strip contacts server-side, retain approval version only in intent references | Reject unconfirmed and stale preview data |
| MOD-06.01 | TASK-025–026 | Manage inactive presets safely before adapters exist | Implement §15.3.8 Settings and APIs with offline checks, reuse pool quotas and recovery, transact versions scopes and audit | Test keyless ownership, hot edits, probe lease and 409. Never claim integration in PH-06 |
| MOD-07.01 | TASK-027–028 | Retain deterministic fallback and prevent translation drift | Preview intent and Google projection, validate typed strategy before freezing, persist draft and approval hashes | Pass §14 library and reject dropped required filters without new LLM call |
| MOD-08.01 | TASK-029–030 | Route, translate and reconcile within one durable budget | Show skip and coverage reasons, implement port and router, persist native state and test batches | Qualify each adapter separately below. No production completion until PH-09 and PH-12 |
| MOD-09.01 | TASK-031–032 | Preserve history across duplicate discoveries | Show source and origin, normalize once and batch upsert observations and run membership transactionally | Replay duplicate across providers and reject spoofed paths |
| MOD-10.01 | TASK-033–034 | Keep output portable across providers | Use existing workbook controls, stream canonical links only, read stable run membership and verify artifacts | Compare identical sets, sheet safety and limits across origins |
| MOD-11.01 | TASK-035 | Keep mail independent of search failures | Show separate delivery state, reserve Resend only, bind mail attempts to existing delivery owner | Exhaust search budget and deliver approved fixture artifact once |
| MOD-12.01 | TASK-036–038 | Join durable execution to real URL processing | Display partial and waiting reasons, recheck live gates, atomically commit fenced checkpoints hits and wake intents | Crash around every boundary, cancel in wait and verify §10 outcome matrix |
| MOD-13.01 | TASK-039 | Explain overlap without leaking payloads | Page observations, query safe projections, index run and batch references | Show one URL and multiple providers with no raw request |
| MOD-13.02 | TASK-040 | Explain outages and incomparable balances | Show health and unit-specific usage, aggregate bounded API stats, group DB windows without double counting | Distinguish empty from outage and estimates from confirmed values |
| MOD-14.01 | TASK-041 | Share the recovery clock across scheduled and manual execution | Expose next wake, reuse recovery cron, fence occurrences and due probes in PostgreSQL | Replay occurrence and verify one probe and no terminal revival |
| MOD-15.01 | TASK-042 | Test disclosure and payment threats | Exercise UI masks, API egress controls and DB binding attacks with synthetic inputs | Block rebinding, cross-origin routing and overage |
| MOD-15.02 | TASK-043 | Validate bounded contention and recovery | Observe responsive UI, fault worker and quota dependencies, measure DB waits and orphan settlement | Meet §33 targets and maintain independent delivery throughput |
| MOD-16.01 | TASK-044 | Exercise all mandatory provider journeys | Drive accessible Settings, mock all adapters and errors, restore disposable DB across crashes | Run TEST-068–119 plus baseline offline suite and Serper regression |
| MOD-17.01 | TASK-045 | Isolate optional service from public routes | No browser network access to engines, constrain container network resources and trusted DB destinations | Demonstrate default-off operation and no exposed port |
| MOD-17.02 | TASK-046 | Verify deployment cost boundary and recovery | Show disabled health, document approved network and credentials, back up encrypted rows separately from master key | Rehearse restore and optional service disablement without paid traffic |

### MOD-08.01 Multi-Search Provider Integration and Execution

- Read §15.3.4 and the applicable matrix row first. **TASK-029.1 · Admission** — Implement port, hard capability matching and route ordering against fake connections. Race revocation and group exhaustion
- Read §15.3.5 and the applicable matrix row first. **TASK-029.2 · Accounting** — Reserve all actions, govern transport, reconcile ambiguous timeouts and test lost leases
- Read §15.3.9 and the applicable matrix row first. **TASK-029.3 · Google contracts** — Gate Bright Data, SerpApi and Serper.dev separately in that order. Test approved templates, operator fidelity, locale, billing and native paging. Keep original four probes
- Read §15.3.9 and the applicable matrix row first. **TASK-029.4 · Heterogeneous contracts** — Gate LangSearch, Exa AI, Tavily and Brave separately. Check native semantic degradation, rights, token ceilings and missing continuations
- Read §15.3.8 and the applicable matrix row first. **TASK-029.5 · Self-hosted contract** — Gate optional SearXNG last with an isolated mock engine, restricted destinations and partial outage fixtures. Deployment stays PH-17
- Read §15.3.7 and the applicable matrix row first. **TASK-029.6 · Continuation** — Persist stream boundaries and async IDs. Exercise restart, replacement overlap, repeated cursors and bounded orphan handling
- Read §15.3.10 and the applicable matrix row first. **TASK-029.7 · Integration** — Connect the confirmed Settings test action, bounded progress and fixture persistence. Reconcile final cap and coverage under cancellation

Keep TASK-029 as the counted parent. Each numbered step must pass individually before parent closure. TASK-030 visualizes committed safe counters and skip reasons. Keep §33.4 targets and enforce masking, abort and rollback at every step. On failure freeze the affected route, preserve receipts and checkpoint evidence, and return to the prior safe configuration without restoring revoked keys. No additional module, feature flags for deferred scope or production traffic.
