# Job Finder coding workflow

**Start here after AGENTS.md.** One primary chat per phase. The main agent plans, writes and checks out the work. REV-001 authorizes the deterministic foundation separately from application phases. Run node scripts/governance/verify-stage1.mjs from the project root. This revision takes precedence over the proposed Stage 1 timing below. See [progress](../tracking/progress.md) and [decisions](../tracking/decision.md) for current authority.

This guide applies the 32-page owner-provided workflow proposal (SHA-256 b07688b350d44caef58c0897b893b1ba1561f4a78423734fa2b9ee696ba47b9b). The document is local. Its examples do not allocate real tasks or override [v3.5](../../MASTER_DEVELOPMENT/README.md). Use existing modules. Development agents never call application LLM adapters, use the credential pool or enqueue work through BullMQ.

## Run a task today

1. **Restore.** Follow AGENTS.md. Reconcile the handoff, approval, actual files, Git and test evidence. If a clean clone lacks the approved package, stop affected work and obtain the original. A handoff cannot replace it.
2. **Bound.** Resolve the task and test against the [plan](../development_plan.md). Select one module, list affected layers, risk, dependencies and exclusions. Record the exact write set and the original status of each path. Use the [task packet](ownership.md). A planning prompt authorizes no implementation.
3. **Agree.** Main agent proposes the smallest change, design impacts, acceptance checks, resource budget, rollback and integration order. Obtain owner plan approval for a new module or material change. Reuse an existing approval covering this exact plan. Stop if a decision would expand scope.
4. **Freeze.** Identify the trusted revision, acceptance cases, checksums, fixture provenance and path owners. In early planning document missing assets explicitly. Do not invent a baseline. For contracts follow [ownership](ownership.md). Do not dispatch writers on a disputed contract.
5. **Execute.** One writer. Use targeted checks after a meaningful change. Verify path changes including new files and deletions. Preserve pre-existing user edits. Keep full raw logs and sensitive data out of packets.
6. **Review.** Compare diff to approved requirements and each negative case. When independent review is required, pass only task, requirements, approved plan, frozen tests, diff and reproducible evidence. If no independent reviewer is available, mark the review pending. Self-review cannot satisfy independence.
7. **Verify.** Apply the current module's actual gates. Run full verification before integration. Use the bounded recovery procedure below. A failure stays visible even when the operator chooses to pause.
8. **Close.** Main agent alone updates the three canonical trackers. Follow §21 and GIT-008, including rechecks after tracking edits. Summarize §24. Never treat an accepted push as merge approval. Obtain explicit owner approval at the protected merge boundary. Stop before next module or phase.

### Routing and task budgets

| Risk | Examples | Route after corresponding stage unlocks | Proposed token ceiling relative to baseline |
|---|---|---|---|
| Small | Isolated label or narrow validation correction | Main only | 1× |
| Medium | Endpoint, settings view or repository operation | Main, explorer if ownership unclear, reviewer | 2.5× |
| Risky | Credentials, auth, parsing, migration, concurrent recovery, egress or deployment | Main, scoped builder when eligible, independent review and security review for sensitive changes | 4× |
| Parallel risky | Approved independent UI and API packages | Main plus two isolated writers, then reviews | 5× |

Use the highest applicable risk. Unknown dependencies require mapping before writing. High coupling, absent contract, shared paths, exhausted budget or unproven benefit means sequential work. Budget is provisional until [evaluation](evaluation_baseline.md). Before spawning and before every repair, compare observed usage and remaining work against the approved budget. Missing counters mean unknown. Never remove a mandatory check to save tokens.

### Repair and evidence

Initial attempt is round zero. Record failures by task, agent and normalized check/error fingerprint. For a local, authorized and reproducible implementation failure, reserve one of **three total** corrective rounds before editing. Retest the smallest failing case, then rerun all affected checks. An identical failure repeated after repair ends the loop early. No nested budgets, new agent resets or extra attempts for relaunches. Stop immediately on missing authorization, drift, unsafe input, missing prerequisites, suspected secrets, failed hooks or exhausted budget. Separate inability to run a check from a failing assertion. Preserve the last valid evidence.

Until automated accounting is approved, main keeps the cumulative count in the task evidence in progress.md and the handoff for unfinished tasks. Record exact command, exit, counts, revision or local diff reference, mandatory status and safe report path. A claimed pass without evidence and a hook timeout both leave the gate open. No automated continuation after a planning request, cancellation or human gate.

## Rollout and promotion criteria

Each row requires evidence and an explicit owner decision before proceeding. Planning examples are not test results.

| Stage | Scope and location | Must demonstrate before promotion |
|---|---|---|
| 1. Deterministic foundation | PH-00 documents only. Separate TASK-047 under REV-001. TASK-013 still owns application CI integration. One writer. | Reject altered acceptance bytes, Git identity changes and protected writes. Prevent VERIFIED on mandatory failure. Fresh chat independently identifies correct task and closed gates. |
| 2. Exploration and review | After Stage 1 acceptance. Add explorer, reviewer, security reviewer, hook smoke tests, shared retries, usage metrics and comparative trials. Still one writer. | Explorer changes nothing. Reviewer detects seeded logic defect. Security reviewer catches synthetic disclosure. Planning and approvals survive stop events. Retry budget survives replacement. No baseline regression. |
| 3. Isolated writers | After Stage 2 acceptance and approval of the particular parallel task. | Common frozen base, disjoint diffs and resources, real integration and E2E pass. Tampered contract blocks integration. Show meaningful timing gains. No automatic promotion of lessons. |

Phase alignment follows PDF §9.1. PH-02 reviews migrations, PH-03 tests recovery and concurrency, PH-04–05 are the earliest potential UI/API pilots, PH-06 requires credential review, PH-07–12 exercise contracts and recovery, PH-13–14 integrate dashboard and scheduling, PH-15 reviews security and performance, PH-16 runs full regressions and PH-17 hands off operations. Phase position never unlocks a stage by itself.

## Component plan, inactive until approved

Use lightweight Node tooling. Keep the original §21.7 validator plan. Stage 1 covers scripts/governance/check-ownership.mjs, check-frozen-contract.mjs and check-git-policy.mjs with negative fixtures under tests/governance/. Check changed paths against the trusted packet, compare frozen bytes to trusted hashes and reject identity drift, unapproved remote/branch and forbidden history operations. Fail nonzero on missing input. Include deterministic checks in existing verification and trusted CI once implemented. No CI self-approval.

### Six recurring procedures

Future repository skills belong in .agents/skills/<name>/SKILL.md. For now use these manual entry points.

| Procedure | Trigger | Source and output |
|---|---|---|
| phase-execution | New session or module | AGENTS.md and steps 1–3 → approval-aware task packet |
| contract-first-development | Shared interface or parallel plan | ownership.md → frozen contract, fixtures and exclusive paths |
| verification-recovery | Checkpoint or failure | Steps 6–7 and repair policy → reproducible evidence or blocker |
| git-checkpoint | Meaningful change | [GIT-001–008](../../MASTER_DEVELOPMENT/governance/github_commit_push_management.md) → reviewed paths, commit and remote evidence when authorized |
| phase-handoff | Every exit | [§21](../../MASTER_DEVELOPMENT/governance/documentation_management.md) → latest checkpoint and continuation or phase starter |
| workflow-evaluation | Proposed workflow revision | evaluation_baseline.md and lessons.md → controlled comparison and owner decision |

### Four proposed events

Register only reviewed project hooks in .codex/hooks.json after actual client payload, trust, matcher and exit-code smoke tests. No hook is being installed. Scripts under scripts/hooks/ would use the following contracts.

| Event | Matcher and script | Proposed timeout | Behavior |
|---|---|---|---|
| PreToolUse | Supported shell/edit tools, pre-tool-use.mjs | 5 s | Deny recognized forbidden commands, credential printing, protected edits and unapproved identity changes. Require approved isolated migrations and explicitly approved deployment. |
| SubagentStop | Separate backend_builder and frontend_builder matchers, subagent-stop.mjs | 90 s | Run only the assigned area check. Builder matchers stay dormant until Stage 3. |
| Stop | No matcher, stop.mjs | 30 s | Check tracking, scope and mandatory evidence. Request a bounded repair only when authorized. Otherwise report the blocker. |
| PostModelRequest | No matcher, model-usage.mjs | 3 s | Advisory numeric counters when available. Never retain prompts, transcripts, credentials or raw outputs. |

Before use, ignore .agent-runtime/ in Git. Keep task-state, retry-counters, metrics and reports there. Use one atomic counter per logical task shared across worktrees, with agent-specific attribution and an exclusive coordinator. A parent session ID cannot identify a child. Detect stop_hook_active and repeated fingerprints. If state is missing or corrupt during recovery, block continuation. Success output minimal, failure diagnostic short and sanitized. Hook denial grants no authority. Independent CI, restricted credentials, sandbox and merge protection remain necessary.

## Capability evidence • 2026-12-12

Windows CLI codex.cmd --version returned 0.174.0. PowerShell blocked the .ps1 shim. The .cmd entry returned help including strict configuration checks, worktrees, sandbox and approval options, with a PATH-alias/home warning in this sandbox. Git 2.56.1.windows.2, Node v24.14.1 and npm 11.11.0. No permission or configuration change.

codex.cmd debug models --bundled listed gpt-6-luna and gpt-6.2-sol. Local cached catalog also listed gpt-6.3-astra. Cached entries include medium and high effort. Catalog presence cannot establish current account access. Leave model inherited until verified in the actual client. User-level PreToolUse configuration exists. No claim of hook trust, payload compatibility or execution.

Before activation validate the installed client schema for .codex/agents/*.toml (name, description, developer_instructions), .codex/config.toml and agents.max_concurrent_threads_per_session. Test in an approved isolated setup. No invented per-agent cwd or sandbox. Verify each event with a synthetic pass, denial, malformed input and timeout. Never bypass trust. References checked against [subagents](https://developers.openai.com/codex/subagents/), [configuration](https://developers.openai.com/codex/config-reference/), [skills](https://developers.openai.com/codex/skills/), [hooks](https://developers.openai.com/codex/hooks/) and [worktrees](https://developers.openai.com/codex/app/worktrees/).
