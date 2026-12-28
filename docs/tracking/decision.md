# Project Decision Log

## 1. Metadata and active decision index

2026-12-12 • SESSION-001 • v3.5. Titles identify decision areas. ACCEPTED records reflect owner-approved master sections only. PROPOSED items are planning recommendations by Codex or master proposals, pending owner decision. No supersessions. Module and test identify a focal review, with full dependencies inherited from [requirements](../requirements.md) and [plan](../development_plan.md). Related designs live in [HLD](../hld.md) and [LLD](../lld.md).

| DEC | Area | Status | Source or proposal context | Requirement | Module | Verify |
|---|---|---|---|---|---|---|
| DEC-001 | Monolith | ACCEPTED | §7 | REQ-001 | MOD-01.01 | TEST-007 |
| DEC-002 | Persistence | ACCEPTED | §§6,8,9 | REQ-002 | MOD-02.02 | TEST-017 |
| DEC-003 | Queue | ACCEPTED | §§7,10 | PIPE-006 | MOD-03.01 | TEST-018 |
| DEC-004 | Hybrid queries | ACCEPTED | §14 | QUERY-001 | MOD-07.01 | TEST-027 |
| DEC-005 | Adapters | ACCEPTED | §§6,15–18 | LLM-002 | MOD-07.01 | TEST-027 |
| DEC-006 | Registry | ACCEPTED | §13 | SOURCE-001 | MOD-04.01 | TEST-020 |
| DEC-007 | Access | ACCEPTED | Module 1.3 | SEC-001 | MOD-01.03 | TEST-014 |
| DEC-008 | Encryption | ACCEPTED | §15.1.8 | KEY-005 | MOD-06.01 | TEST-025 |
| DEC-009 | Outbox and leases | ACCEPTED | §10 | PIPE-005 | MOD-12.01 | TEST-037 |
| DEC-010 | Retention windows | PROPOSED | §29 proposal | OPS-001 | MOD-15.02 | TEST-043 |
| DEC-011 | Route safety | ACCEPTED | §15.2 | LLM-004 | MOD-06.01 | TEST-025 |
| DEC-012 | Hosting choice | PROPOSED | §32 options | DEPLOY-001 | MOD-17.02 | TEST-046 |
| DEC-013 | Artifact storage | ACCEPTED | §§17,32 | EXPORT-001 | MOD-10.01 | TEST-034 |
| DEC-014 | Git authorization | ACCEPTED | GIT-002 | GIT-001 | — | TEST-006 |
| DEC-015 | Verification sequencing | ACCEPTED | §23 and Modules 1.1–1.2 | REQ-001 | MOD-01.01 | TEST-011 |
| DEC-016 | Discovery timestamp | ACCEPTED | §27 and Module 2.1 | REQ-004 | MOD-09.01 | TEST-031 |
| DEC-017 | Validation fixtures | PROPOSED | §14.1 and Module 7.1 | QUERY-002 | MOD-07.01 | TEST-027 |
| DEC-018 | Staged coding workflow | ACCEPTED | Owner PDF §§5–11 | GOV-005 | MOD-01.02 | TEST-013 |
| DEC-019 | Verify-only Git identity | ACCEPTED | Owner PDF §11.1 and GIT-002 | GIT-002 | — | TEST-006 |
| DEC-020 | Independent exploration and review | ACCEPTED | Owner Stage 2 approval, PDF §9 | GOV-005 | — | TEST-052–057 |
| DEC-021 | Controlled parallel writers and learning | ACCEPTED | Owner Stage 3 approval, PDF §9 | GOV-005 | — | TEST-058–064 |
| DEC-022 | Project trust and workflow Git operations | ACCEPTED | Owner confirmation SESSION-008 | GIT-002 | — | TEST-055 |
| DEC-023 | Turn-specific Stop diagnostics | ACCEPTED | Owner approval SESSION-009 | GOV-005 | — | TEST-065–067 |
| DEC-024 | Capability-aware search routing | ACCEPTED | Owner REV-005 §§1–19 | SP-001 | MOD-08.01 | TEST-068–109 |
| DEC-025 | Shared typed ownership and accounting | ACCEPTED | Owner REV-005 §§6–8,14,18 | SP-007 | MOD-02.01 | TEST-088–098 |
| DEC-026 | Provider management and qualification | ACCEPTED | Owner REV-005 §§4–5,19–22 | SP-011 | MOD-06.01 | TEST-110–119 |
| DEC-027 | Future workflow baseline | ACCEPTED | SESSION-014 owner instruction | GOV-005 | — | TEST-120–122 |
| DEC-028 | Revision publication | ACCEPTED | SESSION-014 owner instruction | GIT-002 | — | TEST-121 |
| DEC-029 | Original application licensing | ACCEPTED | SESSION-045 owner confirmation | GOV-004 | — | TEST-006 |
| DEC-030 | Public documentation branch | ACCEPTED | SESSION-046 owner instruction | GIT-002 | — | TEST-006 |

## 2. Decision records

### DEC-001 • Monolith

One API and separate worker share services. Microservices add network and deployment cost for one owner. If independent scaling becomes necessary, profile first and extract behind existing interfaces.

Review REQ-001 with TEST-007 against §7. Owner baseline applies.

### DEC-002 • Persistence

PostgreSQL with pg and ownership FKs provides transactions. Files lose concurrency safety. Bound pool and back up before any forward migration, restore in isolation on failure.

Review REQ-002 with TEST-017 against §§6,8,9. Owner baseline applies.

### DEC-003 • Queue

Redis and BullMQ isolate scheduling from HTTP. In-process timers lose work on sleep. Budget idle commands and reconstruct from durable intents if Redis is replaced.

Review PIPE-006 with TEST-018 against §§7,10. Owner baseline applies.

### DEC-004 • Hybrid queries

Templates keep discovery available when LLM-only generation fails or costs too much. Measure incremental yield and switch to deterministic mode if consent or value is absent.

Review QUERY-001 with TEST-027 against §14. Owner baseline applies.

### DEC-005 • Adapters

Isolate protocol drift behind typed providers. Direct SDK calls in controllers duplicate retries. Disable incompatible capabilities and replace only after fixture checks.

Review LLM-002 with TEST-027 against §§6,15–18. Owner baseline applies.

### DEC-006 • Registry

Store versioned aggregates in DB for cross-host visibility. File reloads can mix revisions. Reject stale edits and restore disabled on erroneous archive.

Review SOURCE-001 with TEST-020 against §13. Owner baseline applies.

### DEC-007 • Access

Single passcode and expiring revocable cookie avoid multi-user complexity and browser storage exposure. Rotate on compromise. Persistence was deferred to module design. SESSION-024 selects a single eight-hour in-memory session with a random opaque cookie, server-side digest and separate CSRF token. Logout, replacement or restart revokes access. Reassess before scaling beyond one instance.

Review SEC-001 with TEST-014 against Module 1.3. Owner baseline applies.

### DEC-008 • Encryption

Per-write AES-GCM with authenticated identity and separate master secret limits DB breach. Plaintext is unsafe. Lost key requires backup or re-entry. Rotate by verified version batches.

Review KEY-005 with TEST-025 against §15.1.8. Owner baseline applies.

### DEC-009 • Outbox and leases

PostgreSQL intent plus fenced token survives lost enqueue. Direct enqueue can strand runs. Reconcile duplicates and retain ambiguous charges. Revisit lease timing only with measured lag.

Review PIPE-005 with TEST-037 against §10. Owner baseline applies.

### DEC-010 • Retention windows

Indefinite detail grows cost and exposure. Prefer 180-day runs, 30-day events/logs and 90-day workbooks with tombstones. Dry-run before approval, halt cleanup and restore backup if references break.

Review OPS-001 with TEST-043 against §29 proposal. No implementation authority.

### DEC-011 • Route safety

Order verified free routes before keys. Automatic paid fallback risks spend and disclosure. Revoke on price, destination or consent changes and revert to templates.

Review LLM-004 with TEST-025 against §15.2. Owner baseline applies.

### DEC-012 • Hosting choice

Start LOCAL for development. Split demo can sleep and exhaust quotas. Choose persistent VM for unattended use only after costs and restore are proven. Revert via tested data transfer.

Review DEPLOY-001 with TEST-046 against §32 options. No implementation authority.

### DEC-013 • Artifact storage

Shared volume locally or bounded database bytes for split hosts. Ephemeral files vanish. On cap pause publication, preserve URLs and regenerate after capacity or verified store migration.

Review EXPORT-001 with TEST-034 against §§17,32. Owner baseline applies.

### DEC-014 • Git authorization

Owner supplied https://github.com/kathans22/job_finder.git and explicitly requested init, origin, main and first README commit/push in SESSION-001. Initialization and staging completed. GCM lists kathans22. In SESSION-003 the owner explicitly approved the existing Git identity for both author and committer. Use existing HTTPS Credential Manager for kathans22 on origin/main for README and Phase 00 generated documentation only. No identity changes or standing permissions for future work. Prefer approved feature branches after bootstrap. On mismatch or revocation stop, preserve local work and reconcile without rewriting history.

Review GIT-001 with TEST-006 against GIT-002. This authorization does not extend to application development.

### DEC-015 • Verification sequencing

2026-12-18 • SESSION-018 • ACCEPTED. Owner requested resolution after the early verifier recommendation. Main introduces root npm run verify in 1.1 and extends and repeats it in 1.2. Require workspace, type, build, tests, governance regression, offline smoke and isolated Compose integration including ledger replay. Missing evidence fails closed. Docker and free test ports are required. Reject a temporary waiver. Reopen affected gates on failure. Revert sequencing only by approved revision. Original proposal follows.

§23 requires npm run verify for implementation modules but 1.2 creates it. Seek approval for explicit equivalent 1.1 checks and full rerun in 1.2, or approved earlier script placement. Until resolved do not waive verification or move work forward. Reopen affected gate on failure.

Review REQ-001 with TEST-011 against §23 and Modules 1.1–1.2. No implementation authority.

### DEC-016 • Discovery timestamp

§27 names first_discovered_at while the schema suggests first_seen_at. Propose a single first_seen_at discovery instant with documented metric alias to avoid divergent writes. Confirm before schema, preserve historical instants if renamed.

Review REQ-004 with TEST-031 against §27 and Module 2.1. No implementation authority.

SESSION-028 • Owner accepted the original proposal for MOD-02.01. Store first_seen_at once as timestamptz. Project first_discovered_at from that value under §27. Retain first discovery on repeated hits. TEST-015 covers persistence, TEST-031 covers later URL processing.

### DEC-017 • Validation fixtures

Part D permits grouped lowercase repair and missing-prefix repair while anti-examples require rejection. Prefix-only examples also lack bodies. Propose rejecting raw invalid input, testing optional repairs separately and treating bare prefixes as template fragments. Confirm before validator, rerun fixture suite if changed.

Review QUERY-002 with TEST-027 against §14.1 and Module 7.1. No implementation authority.

### DEC-018 • Staged coding workflow

SESSION-005 owner approval supersedes the proposed timing below for Stage 1 only. REV-001 permits TASK-047, no implementation of application phases or Stages 2–3. One writer, existing Git identity, feature/agentic-stage-1 on origin, commit and push for this workflow only. No merge.

2026-12-12, SESSION-004. The owner requested starting the workflow described in the local PDF. PH-00 TASK-006 covers manual coordination and planning only. Proposal for TASK-013 after approval of the Phase 01 plan and relevant scope revision. Begin with one writer, trusted checks and frozen criteria. Introduce independent readers after Stage 1 and isolated writers after Stage 2. Immediate parallelism risks overlapping edits, duplicated context and test weakening. Additional review and fixture maintenance cost must be justified by the [comparison protocol](../agentic/evaluation_baseline.md). Keep single-writer operation if evidence is missing or results regress. No runtime dependency or application phase added. Review TEST-006 now and TEST-013 at implementation. Requires owner approval before changing governance, executing tooling or activating later stages.

### DEC-019 • Identity policy conflict

SESSION-005 owner resolved the proposal below. Never change user.name or user.email. Verify the existing identity and stop on mismatch. This restriction supersedes the optional local configuration permission in GIT-002.

2026-12-12, SESSION-004. PDF §11.1 proposes prohibiting even explicitly authorized repository-local identity edits. GIT-002 permits them with approval. Verify only in this workflow. No existing authorization requires a change. Owner decision pending on any permanent override. The stricter proposal reduces accidental attribution changes but requires the owner to correct mismatches. Retain DEC-014 history and never infer a grant. Recheck effective identities at TEST-006 Git preflight and exercise mismatch rejection in TEST-013. If declined, retain the original GIT-002 process.

### DEC-020 • Independent exploration and review

2026-12-12 • SESSION-006. Owner approval of Stage 2 after Stage 1 acceptance authorizes REV-002, TASK-048 only. Limited delegation keeps one main writer. Add three read-only roles, four proposed events, task-level retry accounting, minimal counters, independent review gates and the first matched synthetic comparison. No parallel builders, application implementation, activation of untrusted commands, branch changes or standing Git grants. DEC-019 remains binding. No original document, frozen criterion, runtime or product requirement changes.

The [Stage 2 guide](../agentic/stage2.md) supplements the frozen Stage 1 procedure. Use its local validator for this successor revision. Compare all six cases, retain failures and stop promotion pending independent verification of trust, activation and reviewer evidence. Rollback by leaving project hooks inactive and reverting only reviewed REV-002 paths after authorization. Keep the measurements and historical decision. No schema or data migration.

### DEC-021 • Controlled parallel writers and learning

2026-12-12 • SESSION-007 • REV-003. Owner explicitly approved Stage 3. The technical prerequisite in the workflow PDF remains in force. TASK-049 may begin after TASK-048 passes GATE-020. Keep one writer while the gate is open. A project trust change, Git operations and application implementation each retain their existing independent boundaries. Do not ask for Stage 3 approval again.

At entry to TASK-049 use [ownership and contract review](../agentic/ownership.md). Select independent packages in one approved module, freeze the shared contract before creating lanes, compare both branches against that base and integrate only after checks. Revert to a single writer on drift or inadequate benefit. Learning proposals need measured evidence and owner approval. No change to product scope, runtime or data. Revalidate TEST-058 through TEST-064 before promotion.

### DEC-022 • Project trust and workflow Git operations

2026-12-12 • SESSION-008. Owner approved the outstanding activation, Git and Stage 3 items together. Trust this Job_finder project and the four reviewed commands in .codex/hooks.json. This approval permits verified workflow checkpoints and normal pushes on origin/feature/agentic-stage-2 and origin/feature/agentic-stage-3 using the existing owner identity. No automatic merger, history rewrite, protected branch update or application authorization. Prior identity restriction retained. Trust changes persist locally. Review changed commands again and stop if configuration drifts. Rollback through owner-reviewed hook settings and reviewed reverts only.

### DEC-023 • Turn-specific Stop diagnostics

2026-12-13 • SESSION-009. Owner approved suppressing verification noise for conversation, questions, PR text and planning while preserving implementation safeguards. REV-004 changes diagnostic applicability only. Classify by observed activity and task binding. Avoid inspecting prompts or assistant wording. A quiet return cannot authorize work, count as a passing check or consume a repair. Keep untrusted approvals, missing evidence and failed checks visible. Keep previous hooks until a reviewed change can be installed and verified.

### DEC-024 • Search is a routed MVP operation

2026-12-16 • SESSION-012 • REV-005. The owner explicitly approved the multi-search revision for documentation only. The prior plan selected Serper initially and deferred alternatives. That risked quota lockout, outages and dependence on one query grammar. Keep Serper as an optional preset alongside seven peers. Select by capability and live eligibility before priority. Keep immutable intent, Google projections, independent native streams, a single operation budget, provenance and final local validation. Decline blind broadcast and implicit relaxation. Keep all eight in scope, disabled until verified. Reconsider on incompatible terms, changing APIs or lost mandatory semantics. Any deferral requires an owner decision.

### DEC-025 • Shared substrate with fenced spending

REV-005 extends DEC-002, DEC-008 and DEC-009. Reuse the pool, encrypted keys, scoped windows, fenced ledger and durable dispatch. Distinct category owners and immutable credential versions prevent leakage. Avoid duplicate schedulers, independent retry counters, loose polymorphic references and mixed-unit balances. The search HTTP ceiling remains 300 across routes. Unknown outcomes remain charged conservatively, including cleanup. Contention and delayed reconciliation can reduce throughput. Measure before scaling. No paid fallback or credit purchases.

### DEC-026 • Database configuration and evidence

REV-005 extends DEC-005 and keeps DEC-011 for LLMs. Reject per-provider runtime environment defaults, arbitrary proxy settings and automatic tests on add. Versioned protected Settings plus infrastructure ceilings constrain live routing. PH-06 manages configuration, PH-08 qualifies one adapter at a time. Standard Brave storage terms and SerpApi URL credential risk require resolution before use. No account or adapter has been verified. Recheck every contract and plan change. Only separately approved legacy import may encrypt legitimate Serper credentials into a disabled connection. Roll back by disabling affected modes and fencing work while retaining audit and uncertain use. Never revive an environment fallback. For document rollback preserve the versioned patch and prior local hashes, inspect drift and restore only with owner review.

### DEC-027 • Prior snapshot verification

Original proposal, SESSION-012. The Stage 2 verifier pins earlier task receipts, file scope, Stage 1 hashes and local-only originals. Preserve those historical gates at dd86e92. Consider a separately authorized successor evidence manifest and evaluator for the new approved documentation baseline. Do not modify existing validators, hooks or acceptance fixtures to get a pass. No additional Git authority inferred.

2026-12-17 • SESSION-014. The owner requested both pending actions after the explicit DEC-027 and dedicated branch proposal. ACCEPTED as REV-006, TASK-051. A separate [offline checkpoint](../agentic/rev-006.md) retains SESSION-011 and its frozen checks. Updating the old evaluator in place would invalidate earlier evidence. The new checks cost a full local file comparison and require the owner originals. Reconsider if another baseline or portable CI is approved. Preserve old commits and use an approved corrective change for rollback. No workflow role or app promotion.

### DEC-028 • Revision publication

2026-12-17 • SESSION-014. The owner requested Git commit and push with the proposed dedicated branch and created docs/search-providers at dd86e92. Authorize the REV-005 planning and REV-006 baseline checkpoints only on that origin branch with the unchanged approved identity. Keep local master files, guides, PDF and patch files private. No Stage 2 branch publication, main change, merge, force, identity mutation or standing feature authority. Stop on scope, identity or remote drift. Verify the remote tip after a normal push and record it in the owner report.

### DEC-029 • Original application licensing

2026-12-27 • SESSION-045. The owner confirmed ownership of the original Job Finder application and approved the standard [MIT License](https://github.com/kathans22/job_finder/blob/1532363b18a4bebda051c4c13db39971c1cb41d8/LICENSE) with copyright (c) 2026 Kathan Shah. Only the year and holder placeholders were filled. Third-party terms and notices remain applicable. Keep private owner materials outside the distribution. Check the template and documentation links before publication. Any change to licensing needs separate owner direction. This decision grants no publication, protected merge or deployment authority.

### DEC-030 • Public documentation branch

2026-12-27 • SESSION-046. The owner authorized a dedicated docs/open-source-readiness branch from verified main, scoped documentation commits, push and PR preparation against main. Use the unchanged owner account and explicit staging. Exclude owner materials, PH-04 code, local trackers and private reports from the PR. No merge, default branch update, further release authority or new workflow. Any correction must use reviewed forward commits. Keep DEC-029 and third-party terms intact.

## 3. Business rules register

| BR | Requirement | Decision | Section | Rule | Status |
|---|---|---|---|---|---|
| BR-001 | REQ-003 | DEC-004 | 11–12 | Explicit profile overrides suggestions. Never infer internship or Remote. | ACCEPTED |
| BR-002 | SOURCE-001 | DEC-006 | 13 | Only snapshot eligible variants share source budgets. | ACCEPTED |
| BR-003 | LLM-004 | DEC-011 | 15.2 | Consent and price gates override snapshots. | ACCEPTED |
| BR-004 | SEARCH-001 | DEC-009 | 10,15 | Every reservation counts, even after a crash. | ACCEPTED |
| BR-005 | REQ-004 | DEC-002 | 16 | One owner and normalized URL, many observations. | ACCEPTED |
| BR-006 | EXPORT-001 | DEC-013 | 17 | Verified durable workbook before download or mail. | ACCEPTED |
| BR-007 | EMAIL-001 | DEC-005 | 18 | Confirm recipient on every change, no blind resend. | ACCEPTED |
| BR-008 | SCHED-001 | DEC-009 | 19 | One occurrence and one active owner slot. | ACCEPTED |
| BR-009 | SP-005 | DEC-024 | 15.3.3 | Never silently weaken mandatory source scope. | ACCEPTED |
| BR-010 | SP-004 | DEC-025 | 15.3.4 | No dispatch if free entitlement, upper cost or no-overage protection is uncertain. | ACCEPTED |
| BR-011 | SP-008 | DEC-024 | 15.3.6 | Exhaust eligible alternatives within budget before bounded waiting. | ACCEPTED |
| BR-012 | SP-011 | DEC-026 | 15.3.8 | Confirmed tests remain separate from discovery and delivery. | ACCEPTED |

## 4. Pending decisions

| DEC | Owner decision | Needed before | Status |
|---|---|---|---|
| DEC-010 | Retention windows | Retention activation | PROPOSED |
| DEC-012 | Hosting choice | Host selection | PROPOSED |
| DEC-015 | Verification sequencing | Module 1.1 gate | ACCEPTED |
| DEC-016 | Discovery timestamp | Module 2.1 schema | ACCEPTED |
| DEC-017 | Validation fixtures | Module 7.1 validation | PROPOSED |

## 5. Superseded, rejected or deprecated decisions and revision history

SESSION-002 • Owner requested completion of Phase 00 commit and push to the supplied origin on main. DEC-014 remains PROPOSED for identity and ongoing permissions. This one-time request covers the README and generated planning files only. Confirm existing Git identity or obtain exact approved local identity before committing. No change to global settings or future branch permissions.

SESSION-001 opened the index. No approved revisions or prior decisions replaced. Future changes require new DEC, date/session, old ID, rationale, impact, rollback and revalidation under §21.4.

2026-12-12 • SESSION-003 • DEC-014 moved from PROPOSED to ACCEPTED for this bootstrap. Owner confirmed “Use my existing Git identity” following the commit and push request. Effective author and committer checked against existing name and email without exposing either. No global or local identity changes.

2026-12-12 • SESSION-004 • DEC-018 and DEC-019 proposed. No accepted policy superseded.

2026-12-12 • SESSION-005 • DEC-018 and DEC-019 PROPOSED → ACCEPTED per owner Stage 1 instruction. REV-001 changes workflow scope and Git verification only. No application or data migration. Revalidate TEST-047 through TEST-051 before any promotion.

2026-12-12T18:22:27.6826154+05:30 • SESSION-005 review • DEC-018 and DEC-019 remain ACCEPTED. TEST-047 through TEST-051 passed at d10cbb8. No further decision change. REV-001 does not approve a protected merge, Stage 2, a permanent model choice or any application module. See [operating guide](../agentic/stage1.md).

2026-12-12 • SESSION-006 • DEC-020 ACCEPTED by owner for REV-002 implementation. DEC-018 Stage 1 grant was consumed at 28eac6a. No Git scope extension assumed. GATE-020 remains open. No product decision changed.

2026-12-12 • SESSION-007 • DEC-021 ACCEPTED for Stage 3. GATE-020 remains NOT_PASSED. This approval does not supersede DEC-019 or DEC-020.

2026-12-12 • SESSION-008 • DEC-022 ACCEPTED, DEC-019 unchanged. Stage 2 activation passed.

2026-12-13 • SESSION-008 • DEC-021 and DEC-022 reconciled. NO_MATERIAL_DECISION_CHANGE. Stage 2 activation and Stage 3 synthetic pilot accepted by their technical checks. Product implementation remains unapproved. LESSON-002 in [the pilot report](../agentic/stage3.md) is a proposal only. No automatic policy promotion.

2026-12-13 • SESSION-009 • DEC-023 ACCEPTED for TASK-050. No change to DEC-019 or protected merge authority.

2026-12-13 • SESSION-010 • NO_MATERIAL_DECISION_CHANGE. Owner installation and verification fall under DEC-022 and DEC-023. No permission to bypass project protections.

2026-12-13 • SESSION-011 • NO_MATERIAL_DECISION_CHANGE. Verified the owner-installed correction under DEC-023. DEC-022 still limits publication to approved workflow branches.

2026-12-16 • SESSION-012 • REV-005 owner-approved documentation scope. DEC-024–026 accepted within this revision. DEC-027 remains proposed. DEC-014, DEC-019 and DEC-022 unchanged. No application approval.

2026-12-16 • SESSION-013 • NO_MATERIAL_DECISION_CHANGE. Owner installation of REV-005 verified against all 44 protected targets. DEC-024–026 stand. The historical Stage 2 activation check rejects the revised baseline. DEC-027 remains PROPOSED and no evaluator change, product publication or PH-01 approval follows. DEC-014 and DEC-022 unchanged.

2026-12-17 • SESSION-014 • DEC-027 and DEC-028 ACCEPTED, REV-006. Owner requested resolution of both pending items and made the dedicated branch. Prior grants and historical activation constraints remain unchanged. No approval for PH-01.

2026-12-18 • SESSION-015 • NO_MATERIAL_DECISION_CHANGE. DEC-015 remains PROPOSED. Recommend placing the root verify entry point in MOD-01.01 to satisfy §23, then extending and rerunning in MOD-01.02. No approval inferred. DEC-027 and DEC-028 stand.

2026-12-18 • SESSION-016 • NO_MATERIAL_DECISION_CHANGE. Owner requested implementation of MOD-01.01. DEC-015 and separate publication authority remain pending. Preserve historical branch and hook policy.

2026-12-18 • SESSION-017 • NO_MATERIAL_DECISION_CHANGE. DEC-015 remains proposed. Local Redis port 6380 avoids occupied 6379. No authorization inferred for Git publication or hook changes.

2026-12-18 • SESSION-018 • DEC-015 ACCEPTED per owner request to resolve the proposed sequence. Root verification runs in MOD-01.01. Extend with verify:tracking in 1.2. No hook exception, gate waiver, Git publication or next module approval.

2026-12-18 • SESSION-019 • NO_MATERIAL_DECISION_CHANGE. Owner applied the five-file foundation patch. DEC-015 fulfilled for 1.1. Preserve extension and rerun in 1.2. No hook exception or further authority inferred.

2026-12-18 • SESSION-020 • DEC-014 scope. Owner authorizes only MOD-01.01 commits and push to feature/ph01-initialize. No protected merge or identity change. NO_MATERIAL_DECISION_CHANGE.

2026-12-18 • SESSION-021 • NO_MATERIAL_DECISION_CHANGE. Record implementation scope separately from publication. Historical grants are transcribed below. Signed-off scope is checked by the owner independently of automated validation.

Authority | SESSION-016 | Owner | MOD-01.01 | APPROVED
Authority | SESSION-020 | Owner | MOD-01.02 | APPROVED

2026-12-18 • SESSION-022 • NO_MATERIAL_DECISION_CHANGE. DEC-015 extension complete. Owner installation of the reviewed tracking correction closes BLK-011. No Module 1.2 publication or Module 1.3 authorization inferred.

2026-12-20 • SESSION-023 follows SESSION-022. NO_MATERIAL_DECISION_CHANGE. Verified local MOD-01.02 after resumption. Git scope and next module approval remain separate.

2026-12-20 • SESSION-024 • DEC-014 owner explicitly authorized Module 1.2 commits and publication on feature/ph01-initialize only. No merge or later module publication.

Authority | SESSION-024 | Owner | MOD-01.03 | APPROVED

2026-12-20 • SESSION-024 • DEC-007 implementation detail recorded. NO_MATERIAL_DECISION_CHANGE. Module 1.3 local implementation approved only. Module 1.2 remote tip 3ed9cee verified.

2026-12-20 • SESSION-025 follows SESSION-024. Owner installed protected patch and authorized one additional bounded BLK-013 repair. Regression reproduced before fix, then 14/14 access tests passed. npm run verify exit 0. MOD-01.03 and PH-01 verified locally. No Git publication. NO_MATERIAL_DECISION_CHANGE. DEC-007 remains accepted. A failed network logout cannot establish server revocation. Restart the API if unconfirmed.

2026-12-20 • SESSION-026 follows SESSION-025. NO_MATERIAL_DECISION_CHANGE. DEC-002, DEC-008, DEC-009 and DEC-025 govern the proposed PH-02 plan. DEC-016 remains PROPOSED pending owner confirmation of first_seen_at as the one stored discovery instant with first_discovered_at as its reporting alias. DEC-010 retention windows remain proposed. BLK-014 requires review before changing migration byte policy or expanding the frozen ledger fixture. No approved baseline, Git scope or module authority changed.

2026-12-20 • SESSION-027 • DEC-014. Owner explicitly confirmed documentation reconciliation, verification, commit and push of eligible Module 1.3 work to feature/ph01-initialize. Preserve current identity and keep publication separate from PH-02. No protected merge.

Authority | SESSION-028 | Owner | MOD-02.01 | APPROVED

2026-12-20 • SESSION-028 • Owner approved DEC-016, BLK-014 portability and fixture revisions, TASK-015 and TASK-016 and creation of feature/ph02-database. No authority for TASK-017 or live services. DEC-002 and DEC-025 remain in force. Retain minimal non-secret history and remove replaced resume text under §29. DEC-010 intervals remain proposed.

2026-12-21 • SESSION-028 • DEC-016 implemented in 002 and tested through discovery_times. BLK-014 resolved without changing 001 or rewriting historical receipts. NO_MATERIAL_DECISION_CHANGE since owner acceptance. Preserve the restricted runtime and synthetic-only scope. Credential writer controls in docs/security.md are prerequisites for future review. No PH-02 publication, MOD-02.02 or live authorization inferred.

2026-12-21 • SESSION-029 • DEC-014. Owner authorized eligible MOD-02.01 changes to be committed and pushed to origin/feature/ph02-database using the existing identity. Separate permission covers a local TASK-017 plan only. No implementation, publication of that plan, protected merge, live test or deployment. NO_MATERIAL_DECISION_CHANGE to persistence or provider contracts.

2026-12-25 • SESSION-030 • NO_MATERIAL_DECISION_CHANGE. Resumed the existing DEC-014 publication scope for MOD-02.01 only. TASK-017 remains a local proposal pending explicit implementation and separate Git decisions.

2026-12-25 • SESSION-031 • DEC-014 extended only to eligible TASK-017 commits and push on feature/ph02-database after gates. Owner approved the local seven-checkpoint plan including 007 and test harness extension under DEC-002 and DEC-025. No authority to alter historical SQL, handle secret material, merge or advance.

Authority | SESSION-031 | Owner | MOD-02.02 | APPROVED

2026-12-25 • SESSION-031 • BLK-015 requires the owner installation step in the approved plan. NO_MATERIAL_DECISION_CHANGE. Authorizations and original ledger remain intact. No protected-file override.

2026-12-25 • SESSION-032 • NO_MATERIAL_DECISION_CHANGE. Owner installation resolved BLK-015. DEC-014 covers eligible MOD-02.02 publication only on feature/ph02-database. GATE-003 is a technical result. No authority for protected merge, deployment, live traffic, spending or PH-03 implementation.

2026-12-25 • SESSION-033 • NO_MATERIAL_DECISION_CHANGE. DEC-003 and DEC-009 govern the proposed MOD-03.01 dispatch and recovery design. DEC-002 and DEC-025 require authoritative restricted transactions and conservative settlement. A separate pending submission path, monotonic epoch paired with UUID, additive 008, BullMQ dependency and protected status projection are proposals only. No approved revision, new authority or PH-03 gate credit. DEC-014 has no PH-03 publication grant. Keep FREE_ONLY, zero configured providers and synthetic fixtures only.

2026-12-25 • SESSION-034 • Owner approved A–D for the SESSION-033 plan. DEC-003, DEC-009 and DEC-025 stand. DEC-014 extends only to the new feature/ph03-queue-foundation branch, eligible scoped commits and a safe batch push after verification. No merge, deployment, spending or live providers.

Authority | SESSION-034 | Owner | MOD-03.01 | APPROVED

2026-12-25 • SESSION-034 • BLK-016 stops promotion at the shared repair limit. NO_MATERIAL_DECISION_CHANGE. Keep the approved module and publication boundaries. No approval to reset repairs, bypass hooks or install the failing candidate.

2026-12-25 • SESSION-035 follows SESSION-034. Owner granted a limited exception for BLK-016, at most three additional corrective rounds for TASK-018, six total. A–D stand and the owner switched to the approved branch. No change to product requirements, security controls, tests, publication gates or other repair budgets.

2026-12-26 • SESSION-035 • NO_MATERIAL_DECISION_CHANGE. DEC-003, DEC-009 and DEC-025 remain in force. Owner switch and bounded corrective work resolved BLK-016. All six TASK-018 repair rounds used. BLK-017 requires owner installation of the two protected files and verification of the exact bytes. A–D cover the agreed PH-03 scope and eligible Git actions after verification only. No protected merge or advancement.

2026-12-26 • SESSION-036 • NO_MATERIAL_DECISION_CHANGE. Owner installation resolves BLK-017. DEC-003 and approvals A–D continue within PH-03. No new TASK-018 repair authority, live test approval, protected merge or phase advancement.

SESSION-036 • BLK-018 • NO_MATERIAL_DECISION_CHANGE. TEST-095 reproduced an implementation gap against the existing post-lock deadline requirement. Keep that requirement and the test. No further corrective authority follows from installing 008. TASK-019 and Git publication remain gated.

2026-12-26 • SESSION-037 • BLK-018 • Owner grants exactly round 7 of 7 for maintenance authorization, fencing, lease and deadline validation after lock waits in the unpublished 008 candidate. Main may prepare the separate correction patch and verify it in disposable fixtures. Preserve 001–007, historical validators, owner originals, A–D, and the TASK-019 prerequisite. No live calls, deployment or protected merge.

SESSION-037 • NO_MATERIAL_DECISION_CHANGE. Round 7 of 7 consumed. Keep BLK-018 open until installation and revalidation of the reviewed correction. Only disposable test databases have been used. A persistent database with an existing 008 ledger entry would require a separately reviewed forward migration. No such rollout is authorized.

SESSION-037 • Shutdown recovery preserves the existing owner approvals, BLK-018 installation boundary and consumed 7/7 corrective rounds. NO_MATERIAL_DECISION_CHANGE.

2026-12-26 • SESSION-038 • NO_MATERIAL_DECISION_CHANGE. Owner installation and verification of the approved BLK-018 correction. Preserve A–D, DEC-003 and the existing seven-round TASK-018 cap. Both tasks and GATE-004 passed locally. Status observes worker and maintenance separately with no public diagnostics. Reviewed contract and acceptance criteria unchanged. No authority beyond PH-03.

2026-12-27 • SESSION-039 • NO_MATERIAL_DECISION_CHANGE. DEC-006 and BR-002 remain accepted. PH-04 planning only. Forward 009, validation limits, dependency choices, schema readiness and acceptance cases remain proposals. No authority for implementation, branch, publication, live tests or merge. Preserve prior approval boundaries.

2026-12-27 • SESSION-040 • Owner approved A–D, the SESSION-039 plan under DEC-006, including forward 009, dependency review, MOD-04.01 sequential TASK-020 and TASK-021, feature/ph04-website-management from 2fddecd and eligible verified commits and safe batch publication to that branch only. No protected merge or live tests. NO_MATERIAL_DECISION_CHANGE to the product baseline.
Authority | SESSION-040 | Owner | MOD-04.01 | APPROVED

2026-12-27 • SESSION-041 • NO_MATERIAL_DECISION_CHANGE. Owner confirmed installation and continued A–D within MOD-04.01. BLK-019 resolved. BLK-020 requires an owner recovery decision. No additional repair authority assumed.

2026-12-27 • SESSION-042 • Owner authorized one additional corrective round for TASK-020 and BLK-020. No reset of prior counters. No change to frozen acceptance or scope. NO_MATERIAL_DECISION_CHANGE.

SESSION-042 • BLK-020 resolved. BLK-021 blocks verification and publication. No approval to weaken the socket assertion or exceed the additional round. NO_MATERIAL_DECISION_CHANGE.

2026-12-27 • SESSION-043 • NO_MATERIAL_DECISION_CHANGE. Owner authorized one extra round for TASK-020 BLK-021. No reset of prior attempts or change to acceptance.

SESSION-043 • NO_MATERIAL_DECISION_CHANGE. Round 5 exhausted with a repeated BLK-021 assertion. No further corrective authority assumed. No change to A–D, task order or gates.

2026-12-27 • SESSION-044 • NO_MATERIAL_DECISION_CHANGE. Public readiness review only. MIT remains a recommendation pending explicit owner approval, ownership confirmation and review of third-party terms. No new license, Git authority, visibility change, application change, repair allowance or gate credit.

2026-12-27 • SESSION-045 • DEC-029 ACCEPTED following owner confirmation. The previous recommendation is resolved. No change to the application baseline, task order, repair limits or Git authorization.

2026-12-27 • SESSION-046 • DEC-030 ACCEPTED. The separate direction to resolve BLK-021 was treated as a single bounded exception for diagnostics and correction, without a retry reset or permission to change frozen evidence. The proposed alternative was removed after automatic approval review rejected verification. No new acceptance criteria.

2026-12-27 • SESSION-047 • NO_MATERIAL_DECISION_CHANGE. Owner approved diagnostics and up to two additional corrective rounds for TASK-020 / BLK-021, preserving all frozen cases and A–D. Confirmed owner-merged documentation PR #3. No approval to merge PH-04.

2026-12-27 • SESSION-048 follows SESSION-047 after shutdown. NO_MATERIAL_DECISION_CHANGE. Four verified backend checkpoints through 389e20c are local. TASK-020 complete, TASK-021 IN_PROGRESS under existing approval. Recovered owner UI and reviewed dependency changes. Preserve the frozen TEST-021 cases and the SESSION-047 path limits. No new TASK-020 repairs, live traffic or protected merge authorized.

SESSION-048 • NO_MATERIAL_DECISION_CHANGE. DEC-006 implemented and verified through TEST-020 and TEST-021. GATE-005 passed locally under existing approvals. Phase boundary remains closed pending new owner direction. No live provider test, integration qualification or protected merge.

2026-12-27 • SESSION-050 follows published SESSION-048. Owner authorized integrating the published PH-01–04 work through 4924b5fe11d4cd49503c77e0ceba3499de9efe14 into main at 1532363b18a4bebda051c4c13db39971c1cb41d8 via a verified pull request. Preserve PR #3, Stage 3 history, the license and the PH-04 gate. No authority to advance to PH-05. NO_MATERIAL_DECISION_CHANGE. Existing owner identity, explicit staging, independent verification and a reviewed PR remain required.

2026-12-28 • SESSION-051 follows SESSION-050 after interruption. Owner approval covers integration via one PR, with a merge only after required checks. Source commits 4924b5f and 1532363 unchanged. Main writer verified 137 feature paths, 16 preserved main-side files and four reconciled documents. No owner inputs or separate planning changes included. NO_MATERIAL_DECISION_CHANGE. DEC-006 and Stage 3 pilot history preserved.
