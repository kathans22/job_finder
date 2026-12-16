# REV-005 • Phase 00 documentation review

2026-12-16 • SESSION-012–013 • Installed and verified locally for Phase 00. The owner approved the requirement revision. This record does not authorize implementation. See the [gate record](tracking/progress.md) and [authoritative §15.3](../MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md).

## Decision and impact

The previous discovery design selected Serper first, combined a Google projection with execution and deferred additional providers. The revision retains the Google strategy and makes network execution depend on current, typed capability and account evidence. Eight disabled presets enter the MVP with editable priorities. No adapter, account, plan or commercial right was proven live. Existing §15.2 LLM routing and Resend delivery retain separate owners. URL discovery remains the sole purpose.

The repository at dd86e92 contains plans and agentic tooling, with no app, executable schema, migration or installed product verification suite. Both combined masters and both guides matched at entry. The logical schema baseline is Module 2.1 plus §§10,13,15.1–2. The planned API, database, testing and runbook files are absent. The existing LLD, feasibility, security, performance and phase documents carry the corresponding planning responsibilities. No new implementation documents are prerequisites for this review.

- **HLD** — The worker consumes frozen intent through a router and typed adapters. PostgreSQL admits every action. Redis accelerates invalidation and BullMQ carries reconciled intents. There is no new mandatory service. See docs/hld.md.
- **LLD and data** — Add search_provider_connections, typed capabilities, search_settings, scope memberships, exact windows and reservation debits. Extend provider_keys with exclusive typed ownership and versions. Bind attempts to a single execution owner and native streams to a specific revision. One batch observation per URL maps to unique run membership and historical identity. See docs/lld.md and §15.3.2.
- **Policy** — Intersect infrastructure ceilings, application policy, current quota/provider restrictions, frozen run and source limits, then verified defaults. Inventory of the obsolete MAX_SERPER_REQUESTS_PER_RUN found the 300 cap in §15, §15.1 and .env.example. Its successor MAX_SEARCH_REQUESTS_PER_RUN preserves that bound. No normal search credential environment fallback. The only legacy path is a separately approved, one-time disabled import.
- **Routing** — Eligible routes then keys sort by priority and ID. Restrict the affected scope, rotate for credential failures, move immediately to eligible independent connections after shared exhaustion and never transfer incompatible cursors. Empty success is final under normal stopping. Unknown or paid exposure prevents dispatch. Preserve WAITING_FOR_KEY, execution fencing and independent delivery.
- **Risk** — Guard account rights, scopes, stale evidence, redirect and DNS boundaries, cancellation, unknown debit and concurrent management. No extra paid observability. Measure unit-specific usage, contention, latency, event-loop and resource impact against §33 mocks. Live benchmarks require separate approval.
- **Migration and rollback** — No DB operation here. Preserve encrypted material, receipts and prior balances when importing. The reversible local patch retains the prior original text as a delta. Keep a private copy with the pre-change hashes under evals/manifest.json at dd86e92. To roll back, inspect later changes and seek owner review before reversing only that revision. Do not touch workflow controls.
- **Scope** — Part L.1–7, direct ATS integrations and unrelated optimizations remain deferred. Existing Google guide body and historical appendix remain intact. Live provider management tests are separate from L.4 website previews. The 46 product tasks remain the rollup units. TASK-029.1–7 are sequential steps within MOD-08.01. Phase responsibilities and layer-specific checks are in the [module and task matrix](development_plan.md).

## Dated public evidence for reviewer inspection

The following is a dated extract for reviewing the installed revision, without independent normative authority.

Official public documentation reviewed **2026-12-16** for each row. Numbers describe public offers on that date only. The row's links supply evidence for that product and version. Priorities are editable examples. No qualified integration or live result. Every connection starts disabled and PENDING. All account-specific controls and fields absent from a row are **UNVERIFIED**, including card, region, plan, paid spillover, spend lock, per-key versus account scope, concurrency, reset boundary, Retry-After, exact operator/phrase/path behavior, request/result bounds, versions, deprecation schedule, automation permission, caching and durable storage/export rights. Reject a route for any material unknown. No pagination or async action without explicit evidence. “Sync” refers to the documented request path only.

| Priority and product | Transport, inputs and positive evidence | Semantics and remaining limitations |
|---|---|---|
| 1 Bright Data SERP API, Google web | [Sync](https://docs.brightdata.com/scraping-automation/serp-api/introduction) POST ub.api.brightdata.com/request with Bearer, zone and internally constructed Google search URL. Parsed organic type, URL and position. Light format differs. [Async](https://docs.brightdata.com/scraping-automation/serp-api/asynchronous-requests) separate submission and retrieval via x-response-id. | [Parameters](https://docs.brightdata.com/scraping-automation/serp-api/query-parameters/google) q, gl, hl, tbs, web start offset. Recheck vertical-specific differences and operator fidelity. No arbitrary target. Pin exactly one schema and prove errors, caps and async orphan semantics first. |
| 2 LangSearch Web Search v1 | [POST api.langsearch.com/v1/web-search](https://docs.langsearch.com/api/web-search-api), Bearer JSON query, sync data.webPages.value URLs and usage. [Errors](https://docs.langsearch.com/api/errors) message/msg and variable code, 429 may mean daily or burst. | includeDomains/excludeDomains, freshness presets and date range, count up to 50. Disable text extraction. No verified cursor, strict path, locale or Google grammar. Require a conservative token bound. |
| 3 Exa AI Search | [POST api.exa.ai/search](https://exa.ai/docs/reference/search) x-api-key, JSON query and type, sync results with URL. [Errors](https://exa.ai/docs/reference/error-codes) distinguish team, network and key throttles, honor Retry-After seconds when present. | Domain lists, publication bounds, userLocation and type-dependent numResults up to public 100. Qualify semantic relevance separately, no assumption of strict operators, language or continuation. Reject expensive modes and content extras. |
| 4 Tavily Search | [POST api.tavily.com/search](https://docs.tavily.com/documentation/api-reference/endpoint/search), Bearer JSON query, sync results with URL, optional usage, structured errors including plan limits. | Pin basic and disable automatic selection, full content and generation. Restrictive domain inclusion, exclusions, time_range, country and up to 20 results. No guaranteed path, Boolean fidelity or cursor. |
| 5 SearXNG self-hosted, engine-specific | [Search API](https://docs.searxng.org/dev/search_api.html) GET or form POST /search, q and format=json, sync. Conditional keyless, confirm local auth, URL schema, disabled formats and partial engine errors on pinned build. | language, engines, pageno from 1 and conditional time_range. No uniform operators, domain filters, sizes or coverage across engines. [Settings](https://docs.searxng.org/admin/settings/settings_search.html) and [container](https://docs.searxng.org/admin/installation-docker.html). |
| 6 SerpApi Google Search | [Search](https://serpapi.com/search-api) Google engine, q and api_key parameter, /search.json, organic results and search metadata. Sync or async archive retrieval. [Status](https://serpapi.com/api-status-and-error-codes) error field and 429 can indicate exhausted searches. | gl, hl, location, tbs and [start offsets](https://serpapi.com/pagination). Verify operators and actual page boundaries. Block until verified secret-safe transport avoids URL credentials. Never follow returned pagination links. |
| 7 Serper.dev Google | [Product example](https://serper.dev/) illustrates organic links, titles and snippets. Qualify endpoint, method, credential header, request, errors, sync behavior and billing independently from SerpApi. | Public example insufficient to freeze locale, time, autocorrection, page and size fields. Require current authorized account docs, contract fixtures and the four Module 8.1 Google checks. No default preference. |
| 8 Brave Web Search v1 | [GET or POST api.search.brave.com/res/v1/web/search](https://api-dashboard.search.brave.com/documentation/services/web-search) X-Subscription-Token, q, sync web results. [Limits](https://api-dashboard.search.brave.com/documentation/guides/rate-limiting) distinguish RATE_LIMITED from CREDIT_EXHAUSTED. | site operator, country, search_lang, freshness, count up to 20 and zero-based page offset through 9. Recheck path and exact operator behavior. Storage conflict below blocks use. |

| Preset | Dated plan and quota evidence | Decision and rights gate |
|---|---|---|
| Bright Data | [Pricing](https://brightdata.com/pricing/serp) advertises 5K records monthly without card and spend controls on paid plans. Successful delivery basis. Async retrieval described separately. | Verify record conversion, zone limits, trial eligibility, no auto-upgrade and [licence](https://brightdata.com/license). Never convert records to guaranteed requests. |
| LangSearch | [Pricing](https://langsearch.com/pricing) shows 5 RPS for new accounts, TPM and daily tokens resetting 00:00 UTC. Existing rates can differ. | Verify actual account ceiling, output bound, grouping and [permitted use](https://langsearch.com/terms-of-service). Do not infer unrestricted storage. |
| Exa | [Team billing](https://exa.ai/docs/admin/billing) Starter monthly $10 refreshed on calendar day one plus a distinct one-time $10 bonus, team-wide 10 QPS for ordinary search with possible lower key limits. [Rates](https://exa.ai/docs/admin/pricing) vary by type, extra results and summaries. | Check reset zone, auto-recharge off, effective plan and [terms](https://exa.ai/terms). Never roll trial into recurring credit. |
| Tavily | [Billing](https://help.tavily.com/articles/8298987937-billing-credits-usage-limits) Researcher advertises 1,000 monthly credits, no card, basic one vs advanced two, payment requires opt-in. [Limits](https://docs.tavily.com/documentation/rate-limits) shared organization/personal 100 RPM on Researcher and Retry-After. | Verify pay-as-you-go off, renewal date and project limits. [Retention guidance](https://help.tavily.com/articles/1612400809-storing-caching-retaining-output) permits internal metadata storage and caching subject to applicable rights. |
| SearXNG | [Deployment](https://docs.searxng.org/admin/installation-docker.html) is operator-managed. Software availability proves neither hosting cost nor engine entitlements. | Verify every upstream's automation, retention, billing, throttling, locale and failure behavior plus network capacity. No default unlimited balance. |
| SerpApi | [Pricing](https://serpapi.com/pricing) monthly successful-search accounting excludes cached and failed searches. Check automatic early renewal and hourly throughput. [Account evidence](https://serpapi.com/account-api) required. | Verify exact free tier, renewal disabled, archive rights and [terms](https://serpapi.com/terms). Provider cache hits still spend HTTP attempts. |
| Serper | [Offer](https://serper.dev/) advertises 2,500 signup queries without card. Treat as finite pending evidence of recurrence and per-page cost. | [Terms](https://serper.dev/terms) prohibit multiple accounts and evasion. [Privacy](https://serper.dev/privacy) does not establish approval for permanent search data. Recheck QPS, expiry and payment controls. |
| Brave | [Pricing](https://api-dashboard.search.brave.com/documentation/pricing) lists monthly credits. [Help](https://api-dashboard.search.brave.com/documentation/resources/help-feedback) addresses card verification. Rate headers include remaining and reset by dimension. | [Terms](https://api-dashboard.search.brave.com/terms-of-service) restrict storage to transient use under standard conditions. Durable discovery history and exports require explicit compatible rights. Keep blocked pending written evidence. |

Qualification record per deployment, preset, mode and revision must capture official URLs and review/expiry dates, product version and deprecation notices, applicable account/region/plan, payment proof and stop controls, reset samples, supported and rejected capability fixtures, error and rate headers, data processing terms including provider retention, local export rights, reviewer and sanitized evidence references. Recheck on policy, plan, endpoint or contract change. No live tests in PH-00. PH-08 qualifies one adapter at a time with synthetic fixtures then only expressly capped permitted probes. A blocked adapter stays visible and in scope until an owner decision.

## Stable acceptance crosswalk

Every case is planned only. The complete fixture assertions are in §15.3.10. No runtime pass follows from this review.

| Requirement | Outcome | Phases | Focal tasks | Test cases |
|---|---|---|---|---|
| SP-001 | Live settings and deterministic routing | 6,8 | TASK-025, TASK-029 | TEST-068, TEST-069, TEST-074, TEST-075 |
| SP-002 | Typed ownership, keyless auth and origin binding | 2,6,15 | TASK-016, TASK-025, TASK-042 | TEST-070, TEST-071, TEST-072, TEST-113 |
| SP-003 | Qualified versioned capability intersection | 4,6,8 | TASK-020, TASK-025, TASK-029 | TEST-073 |
| SP-004 | FREE_ONLY and shared exact windows | 2,6,8 | TASK-016, TASK-026, TASK-029 | TEST-077, TEST-089, TEST-090, TEST-091, TEST-096, TEST-097, TEST-118 |
| SP-005 | Immutable intent and verified translation | 5,7,8,12 | TASK-022, TASK-027, TASK-029, TASK-036 | TEST-099, TEST-100, TEST-109 |
| SP-006 | Scoped failure and cancellation-safe admission | 6,8,12 | TASK-026, TASK-029, TASK-037 | TEST-076, TEST-078, TEST-079, TEST-080, TEST-115 |
| SP-007 | Fenced atomic accounting and settlement | 2,3,6,8,12 | TASK-016, TASK-018, TASK-026, TASK-029, TASK-037 | TEST-088, TEST-092, TEST-093, TEST-094, TEST-095, TEST-098 |
| SP-008 | Circuit probes and bounded durable waits | 3,6,12,14 | TASK-018, TASK-026, TASK-037, TASK-041 | TEST-081, TEST-082, TEST-083, TEST-084, TEST-085, TEST-086, TEST-087 |
| SP-009 | Native continuation and async checkpoints | 2,3,8,12 | TASK-016, TASK-018, TASK-029, TASK-037 | TEST-102, TEST-103, TEST-104, TEST-105, TEST-106, TEST-107 |
| SP-010 | Validated provenance and independent outputs | 9,10,11,16 | TASK-031, TASK-033, TASK-035, TASK-044 | TEST-101, TEST-108, TEST-119 |
| SP-011 | Protected management and confirmed tests | 1,6,8,13 | TASK-014, TASK-025, TASK-029, TASK-040 | TEST-110 |
| SP-012 | Egress isolation, diagnostics and capacity | 1,8,13,15,17 | TASK-009, TASK-029, TASK-040, TASK-042, TASK-043, TASK-046 | TEST-111, TEST-112, TEST-114, TEST-116, TEST-117 |

## Files in the revision

### Project documentation

- docs/requirements.md
- docs/development_plan.md
- docs/hld.md
- docs/lld.md
- docs/performance.md
- docs/security.md
- docs/feasibility.md
- docs/tracking/decision.md
- docs/tracking/progress.md
- docs/tracking/session_handoff.md
- docs/rev-005-review.md

### Protected file delta

REV-005-specification.patch · SHA-256 e8f569fff307c6811a82c4d8a7099a2a6d6d9164d565b731e04df3d54dfc91ad. Local owner maintenance only. The Git addendum remains unchanged.

- MASTER_DEVELOPMENT/prompt.md
- MASTER_DEVELOPMENT/instructions.md
- MASTER_DEVELOPMENT/requirements.md
- MASTER_DEVELOPMENT/technology_stack.md
- MASTER_DEVELOPMENT/architecture.md
- MASTER_DEVELOPMENT/business_rules/profile_and_website.md
- MASTER_DEVELOPMENT/business_rules/query_generation.md
- MASTER_DEVELOPMENT/business_rules/search_execution.md
- MASTER_DEVELOPMENT/business_rules/provider_key_management.md
- MASTER_DEVELOPMENT/business_rules/llm_configuration.md
- MASTER_DEVELOPMENT/business_rules/url_excel_email_scheduler.md
- MASTER_DEVELOPMENT/governance/documentation_management.md
- MASTER_DEVELOPMENT/development/development_plan.md
- MASTER_DEVELOPMENT/development/phases/phase_00_discovery.md
- MASTER_DEVELOPMENT/development/phases/phase_01_foundation.md
- MASTER_DEVELOPMENT/development/phases/phase_02_database.md
- MASTER_DEVELOPMENT/development/phases/phase_03_queue_foundation.md
- MASTER_DEVELOPMENT/development/phases/phase_04_website_management.md
- MASTER_DEVELOPMENT/development/phases/phase_05_profile_resume.md
- MASTER_DEVELOPMENT/development/phases/phase_06_credentials.md
- MASTER_DEVELOPMENT/development/phases/phase_07_llm_query_generation.md
- MASTER_DEVELOPMENT/development/phases/phase_08_search_execution.md
- MASTER_DEVELOPMENT/development/phases/phase_09_url_processing.md
- MASTER_DEVELOPMENT/development/phases/phase_10_excel.md
- MASTER_DEVELOPMENT/development/phases/phase_11_email.md
- MASTER_DEVELOPMENT/development/phases/phase_12_search_pipeline.md
- MASTER_DEVELOPMENT/development/phases/phase_13_dashboard.md
- MASTER_DEVELOPMENT/development/phases/phase_14_scheduler.md
- MASTER_DEVELOPMENT/development/phases/phase_15_security_reliability.md
- MASTER_DEVELOPMENT/development/phases/phase_16_e2e_testing.md
- MASTER_DEVELOPMENT/development/phases/phase_17_deployment.md
- MASTER_DEVELOPMENT/future_requirements.md
- MASTER_DEVELOPMENT/governance/reliability_and_governance.md
- MASTER_DEVELOPMENT/deployment.md
- MASTER_DEVELOPMENT/governance/performance_and_security.md
- MASTER_DEVELOPMENT/revision_history.md
- MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md (new)
- MASTER_DEVELOPMENT/MASTER_DEVELOPMENT_PROMPT.md
- MASTER_DEVELOPMENT_PROMPT.md
- MASTER_DEVELOPMENT/README.md
- google-job-search-guide.md
- MASTER_DEVELOPMENT/business_rules/google-job-search-guide.md
- AGENTS.md
- .env.example

## Checks and open decisions

- Baseline node scripts/verify-workflow.mjs passed 33 workflow tests, 11 frozen files and 43 originals. It exited 1 after authorized planning changes with “Frozen contract changed”. It targets earlier hashes. No verifier or frozen test was altered. DEC-027 proposes independent successor verification. npm run verify and verify:tracking are absent.
- git apply --check REV-005-specification.patch returned 0 on the original checkout. An in-memory replay of each hunk matched the intended 44 files. Both masters agree, modular reconstruction matches in order excluding navigational additions and blank lines, guides preserve the original bytes as text, 18 phases and 25 modules remain, 75 active requirements and seven deferred, 52 new tests. After owner installation, git apply --reverse --check REV-005-specification.patch exited 0. Readback matched every target to that replay. Get-FileHash matched both master copies and both guides pairwise. The modular and combined texts agree across 2,880 substantive lines.
- Windows PowerShell, node --test tests/stage2/stage2.test.mjs tests/turn-activity.test.mjs exited 0 (33/33 offline workflow regression tests). node scripts/verify-workflow.mjs again exited 1. It checks historical Stage 2 activation including SESSION-011, not PH-00 acceptance. BLK-008 remains open. git diff --check exited 0. Verified 930 local references, table widths, 46 task/test pairs, every SP mapping and the three tracker structures.
- PH-00 documentation gate GATE-001 PASSED (6/6). Overall 6/46. No outstanding discovery task. No implementation or live evidence. Next authorized action is owner review only.
- Scoped reviewer and security reviewer found credential version, cleanup ownership and fallback issues. The installed revision addresses them and both scoped rechecks passed. No approval for runtime behavior. DEC-024–026 reflect the owner's scope. DEC-027, unresolved provider evidence and existing proposals remain open.
- DEC-022 is workflow-only. No automatic publication to that branch or main. The prior Stage 2 tip dd86e92 matched origin. Keep this patch and prior owner files local pending explicit publication scope. No hosted CI claim.

## NEXT PHASE — NEW CHAT STARTER PROMPT

```text
Continue the existing Job Finder project in a separate Phase 01 chat. This prompt grants no approval. First reconcile the local project and obtain explicit owner approval for PH-01 Module 1.1 and its plan before starting implementation. Stop on a missing dependency, approval, gate discrepancy or conflicting requirement.

Read AGENTS.md and docs/tracking/session_handoff.md, docs/tracking/progress.md, docs/tracking/decision.md. Read docs/requirements.md, docs/development_plan.md, docs/hld.md, docs/lld.md, docs/performance.md, docs/security.md, docs/feasibility.md and docs/rev-005-review.md. Follow docs/agentic/workflow.md, ownership.md in that folder and the approved independent review controls.

Inspect the entire local MASTER_DEVELOPMENT/ tree. Within it read README.md, prompt.md, instructions.md, requirements.md, architecture.md (especially §§7.1–7.2 and 10), technology_stack.md, development/development_plan.md, development/phases/phase_00_discovery.md for prior exit criteria and development/phases/phase_01_foundation.md for execution. Read governance/documentation_management.md, governance/github_commit_push_management.md, governance/reliability_and_governance.md, governance/performance_and_security.md including §33.4, deployment.md, business_rules/search_provider_configuration.md §15.3, provider_key_management.md and search_execution.md in business_rules/. Recursively load all applicable dependencies immediately before each phase, module, function, layer and test. Verify wording in root MASTER_DEVELOPMENT_PROMPT.md when needed. Preserve the local master documents, Google examples and Git addendum.

Inspect actual source, Git branch, HEAD, remotes, index, untracked changes, identity, package scripts, tool versions and CI. Verify GATE-001, TEST-001–006 and installed REV-005 against local files. SESSION-013 recorded 6/46, no app and unpublished changes at dd86e92 on feature/agentic-stage-2. Do not assume another checkout has the revision. Do not reapply the patch. Reconcile BLK-008 and DEC-027. Keep the historical Stage 2 activation failure explicit. Do not change or bypass workflow controls. Confirm approved workspace, branch and Git scope before writing. Preserve unrelated changes and never change Git identity.

Only after fresh approval, begin PH-01 MOD-01.01 Initialize the Project at TASK-007 / TEST-007. Verify current Active LTS, npm, portable layout and prerequisites first. Check BLK-002–004 and resolve DEC-015 before closing Module 1.1. Follow TASK-007–011, functionality references and original acceptance criteria. Plan startup with no provider keys. Preserve SP-001–012, database-backed Settings and FREE_ONLY. No adapter work, live requests, paid services, deployment or unrelated modules. Do not start 1.2 or 1.3 automatically.

Run applicable targeted and full verification including npm run verify and npm run verify:tracking when defined and safe. Preserve frozen checks and report actual failures. After every prompt, including blocked work, inspect the diff, update progress and changelog, reconcile decisions, rewrite handoff, check governance and complete only explicitly authorized Git operations with post-push evidence. Keep CI distinct. Stop for approval after the module. For an incomplete phase give a same-phase continuation. Only after all three modules and GATE-002 pass, generate the standalone PH-02 starter with applicable references including §15.3 and fresh authorization required. Do not execute PH-02. Repeat the one-chat-per-phase rule through final operations handoff.
```
