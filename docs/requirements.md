# Personal Job Finder • v3.5 + REV-005 acceptance baseline

Use the [approved vision](../MASTER_DEVELOPMENT/requirements.md), [contracts](../MASTER_DEVELOPMENT/README.md) and §28. Repeated portal visits miss title variants and indexed employer boards. One owner should configure preferences once, inspect a manual preview or schedule daily discovery, and receive an organized workbook. Measure time saved and incremental valid-pattern URLs. A URL says nothing conclusive about availability, eligibility or hiring odds. Never scrape Google, fetch jobs, fabricate links, rank candidates, match descriptions, score skills or apply. LLMs only generate queries. Labels may use returned titles and snippets.

## Coverage of §4

| Items | Acceptance path |
|---|---|
| 1–7 | REQ-003 and PRIV-001 support profile-only, confirmed resume assistance and combined input. Show approximate experience on profile and results. |
| 8 | SOURCE-001 through SOURCE-003 protect registry edits and history. |
| 9, 23, 24 | KEY, LLM and QUERY cover mapped credentials, free-only fallback and generation. |
| 10–13 | SEARCH and REQ-004 cover pages through distinct historical identities. |
| 14–18 | REQ-005, EXPORT, EMAIL, PIPE and SCHED cover history, workbook and manual or scheduled execution. |
| 19–22 | PIPE, KEY, SEARCH and REQ-005 expose real progress, cost, retries and setup. |
| 25 | DEPLOY, PERF and OPS cover availability, limits and operation. |

Every implementation must also meet §§5.1,20,23,31,33. Use responsive keyboard-accessible UI, labels, visible focus, live status, descriptive loading/empty/error/success states, destructive confirmations and no mock production data. Thin controllers, shared validation, bounded failure and redacted observability are acceptance conditions.

## Requirement register

Phase numbers identify cross-cutting owners. Tasks are focal checks. All tasks of each listed phase also inherit its applicable §28 obligations and §33.4 gate. Join TASK to TEST and MOD in [plan](development_plan.md) and execution evidence in [progress](tracking/progress.md). Decomposition within grouped IDs indexes the full source contract without narrowing it. All entries inherit revision v3.5 plus GIT addendum.

| ID | Acceptance criterion | Phases | Focal tasks |
|---|---|---|---|
| REQ-001 | §6 and §8 compatible typed shell, HTTP, isolated infrastructure and toolchain with honest health | 0 1 | TASK-001, TASK-007, TASK-008, TASK-009, TASK-011, TASK-012 |
| REQ-002 | §20 relational constraints, migrations and parameterized repositories preserve ownership | 2 | TASK-015, TASK-017 |
| REQ-003 | §§11–12 validated profile, multiple roles, technologies, exclusions, locations, seniority and employment, experience 0 to configured max, week default, timezone and confirmed email | 5 | TASK-022 |
| REQ-004 | §16 reject non-postings, preserve unknown identity and split found, new and known | 9 | TASK-031, TASK-032 |
| REQ-005 | §27 accessible history and dashboard match persisted status, readiness, costs and coverage | 13 | TASK-039, TASK-040 |
| REQ-006 | §§5–5.1 and 31 complete journey, URL-only exclusions and failure regressions | 16 | TASK-044 |
| PIPE-001 | §10 legal transitions, one active per profile | 12 | TASK-036 |
| PIPE-002 | Draft expires or approves once with current revision | 12 | TASK-028, TASK-036 |
| PIPE-003 | Cancel fences work and retry inherits checkpoints and cost | 12 | TASK-037, TASK-038 |
| PIPE-004 | Separate complete, partial, failed and email outcomes | 12 | TASK-037, TASK-038 |
| PIPE-005 | Atomic intent with creation | 3 12 | TASK-016, TASK-018, TASK-037 |
| PIPE-006 | Reconcile loss and duplicate dispatch | 3 12 | TASK-018, TASK-037 |
| PIPE-007 | Expired token cannot write or reserve | 3 12 | TASK-018, TASK-037 |
| PIPE-008 | Page hits and checkpoint commit together | 3 12 | TASK-037 |
| SOURCE-001 | §13 eligible PostgreSQL snapshot consistent and immutable | 2 4 12 | TASK-015, TASK-020, TASK-036 |
| SOURCE-002 | Insert-only seed, versioned protected CRUD and archive | 2 4 | TASK-015, TASK-020, TASK-021 |
| SOURCE-003 | Owner verification per variant survives restart and is visible across processes | 4 8 9 17 | TASK-020, TASK-021, TASK-031, TASK-032, TASK-046 |
| PRIV-001 | §11 optional local resume, explicit preview and destination consent, no raw prompt data or implicit recipient | 5 | TASK-022, TASK-023, TASK-024 |
| KEY-001 | §15.1 live priority selection and masked control | 6 | TASK-025 |
| KEY-002 | Recover due cooldown only and restore priority | 6 | TASK-026 |
| KEY-003 | Disabled and invalid remain unavailable | 6 | TASK-026 |
| KEY-004 | Shared account, project and model limits apply across keys | 6 | TASK-026 |
| KEY-005 | Authenticated encryption, rotation, deletion and separate recovery | 6 | TASK-016, TASK-025 |
| KEY-006 | Single leased probe and bounded durable wake | 6 | TASK-026 |
| LLM-001 | §15.2 DB connections, exact models and same-connection key mappings | 2 6 7 12 15 | TASK-016, TASK-025, TASK-036 |
| LLM-002 | Native and compatible capability-gated response parsing | 2 6 7 12 15 | TASK-027 |
| LLM-003 | Ordered routes and mapped keys share one persisted budget | 2 6 7 12 15 | TASK-027, TASK-037 |
| LLM-004 | Verified free only, destination and upstream consent rechecked on dispatch | 2 6 7 12 15 | TASK-025, TASK-027, TASK-042 |
| DEPLOY-001 | §32 portable profiles and explicit availability | 0 1 3 10 17 | TASK-005, TASK-010, TASK-045, TASK-046 |
| DEPLOY-002 | Continuous worker readiness or visible degradation | 0 1 3 10 17 | TASK-018, TASK-019, TASK-041, TASK-046 |
| DEPLOY-003 | Durable shared artifacts and measured limits | 0 1 3 10 17 | TASK-034, TASK-045, TASK-046 |
| QUERY-001 | §14 diverse templates plus optional per-site enrichment | 7 | TASK-005, TASK-027 |
| QUERY-002 | §14.1 syntax and explicit preferences enforced in code | 7 | TASK-027 |
| QUERY-003 | Persist provenance, preview and visible fallback | 7 | TASK-028 |
| SEARCH-001 | §15 atomic request cap includes ambiguous attempts and retries | 8 | TASK-029, TASK-038 |
| SEARCH-002 | Fair coverage, bounded paging, stopping and usage | 8 | TASK-029, TASK-030 |
| EXPORT-001 | §17 verified URL-first workbook in three modes with safe retry | 10 | TASK-033, TASK-034 |
| EMAIL-001 | §18 confirmed destination, stable delivery and safe UNKNOWN handling | 11 | TASK-035 |
| SCHED-001 | §19 timezone occurrence once, bounded catch-up, no overlap | 14 | TASK-041 |
| SEC-001 | §29 access, session, CSRF and redaction | 1 15 | TASK-014, TASK-042 |
| SEC-002 | §33 trust boundaries and negative tests | all | TASK-003, TASK-042 |
| SEC-003 | §7.2 enforce controls under load | all | TASK-004, TASK-042 |
| OPS-001 | §29 safe retention and isolated restore with degraded readiness | 15 17 | TASK-043, TASK-046 |
| PERF-001 | §7.1 capacity and throughput model | 0 3 7 8 12 17 | TASK-003, TASK-046 |
| PERF-002 | Bounded fair coordinator with backpressure | 0 3 7 8 12 17 | TASK-018, TASK-027, TASK-029, TASK-037 |
| PERF-003 | §7.2 event loop, cancellation and CPU isolation | 1 3 5 10 12 | TASK-009, TASK-018, TASK-023, TASK-033, TASK-037 |
| PERF-004 | Measured pool, lock, query and batch costs | 2 4 6 8 9 13 | TASK-010, TASK-017, TASK-020, TASK-026, TASK-029, TASK-031, TASK-039 |
| PERF-005 | Bound memory for parsing, URLs, artifacts and delivery | 5 9 10 11 13 | TASK-023, TASK-031, TASK-033, TASK-035 |
| PERF-006 | Paginated UI and bounded polling | 5 9 10 11 13 | TASK-039, TASK-040 |
| PERF-007 | §33 repeated baseline, regression, soak and deployment cost | 15 16 17 | TASK-004, TASK-043, TASK-044, TASK-046 |
| GOV-001 | §21 canonical files and every-prompt checkpoint | all | TASK-006 |
| GOV-002 | Stable traceability and decision history | all | TASK-002 |
| GOV-003 | Verified counts and exact handoff | all | TASK-006 |
| GOV-004 | Owner scope and impact-based revalidation | all | TASK-006 |
| GOV-005 | Deterministic checks, fixtures and CI | all | TASK-006, TASK-013 |
| GIT-001 | §1 repository-specific authority only | all | TASK-006 |
| GIT-002 | §2 verified non-secret onboarding | all | Every checkpoint |
| GIT-003 | §3 owner author and committer, no foreign identity | all | Every checkpoint |
| GIT-004 | §4 meaningful checkpoints and actual counts | all | Every checkpoint |
| GIT-005 | §5 approved branch and explicit safe staging | all | Every checkpoint |
| GIT-006 | §6 reviewed conventional commit with task references | all | Every checkpoint |
| GIT-007 | §7 authorized batch, exact tip and separate CI | all | Every checkpoint |
| GIT-008 | §8 reconcile and report each prompt | all | TASK-013 |

## Search management and discovery

[§15.3 Search Providers](../MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md) extends SEARCH-001/002. All eight presets are disabled initially. No integration is confirmed by this planning revision. Search UI and management are MVP. Focal implementation tasks follow. Revalidate end to end at TASK-044 using §15.3.10, TEST-068–119.

| ID | Acceptance criterion | Phases | Focal tasks |
|---|---|---|---|
| SP-001 | Live settings and deterministic routing | 6,8 | TASK-025, TASK-029 |
| SP-002 | Typed ownership, keyless auth and origin binding | 2,6,15 | TASK-016, TASK-025, TASK-042 |
| SP-003 | Qualified versioned capability intersection | 4,6,8 | TASK-020, TASK-025, TASK-029 |
| SP-004 | FREE_ONLY and shared exact windows | 2,6,8 | TASK-016, TASK-026, TASK-029 |
| SP-005 | Immutable intent and verified translation | 5,7,8,12 | TASK-022, TASK-027, TASK-029, TASK-036 |
| SP-006 | Scoped failure and cancellation-safe admission | 6,8,12 | TASK-026, TASK-029, TASK-037 |
| SP-007 | Fenced atomic accounting and settlement | 2,3,6,8,12 | TASK-016, TASK-018, TASK-026, TASK-029, TASK-037 |
| SP-008 | Circuit probes and bounded durable waits | 3,6,12,14 | TASK-018, TASK-026, TASK-037, TASK-041 |
| SP-009 | Native continuation and async checkpoints | 2,3,8,12 | TASK-016, TASK-018, TASK-029, TASK-037 |
| SP-010 | Validated provenance and independent outputs | 9,10,11,16 | TASK-031, TASK-033, TASK-035, TASK-044 |
| SP-011 | Protected management and confirmed tests | 1,6,8,13 | TASK-014, TASK-025, TASK-029, TASK-040 |
| SP-012 | Egress isolation, diagnostics and capacity | 1,8,13,15,17 | TASK-009, TASK-029, TASK-040, TASK-042, TASK-043, TASK-046 |

## Deferred scope

| ID | Enhancement and owning phases | Scope |
|---|---|---|
| FUT-001 | Productivity suggestions • 2,7–9,13 | DEFERRED |
| FUT-002 | Manual URL annotations • 2,9,13 | DEFERRED |
| FUT-003 | Named presets • 2,5,12–14 | DEFERRED |
| FUT-004 | Live Test Search UI • 4,8,9 | DEFERRED |
| FUT-005 | Run-now overrides • 5,12,13 | DEFERRED |
| FUT-006 | Pinned and suppressed queries • 7,8,12,13 | DEFERRED |
| FUT-007 | Editable DB search/output defaults • 2,5,8,10,12 | DEFERRED |

Preserve provenance, single owner, effective snapshots, offline validation and existing export modes only. [Part L](../MASTER_DEVELOPMENT/future_requirements.md) retains future acceptance. After MVP consider 007 then 003, 005 and 006, independent 004 and 001 when ready, 002 last. Require individual approval. Also exclude accounts, search providers beyond the eight approved presets, additional notification providers, direct ATS integrations and AI routing optimization, arbitrary export customization, website result quotas, link checks and advanced retention UI.
