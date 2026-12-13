# Stage 2 operating guide

REV-002 • TASK-048 • DEC-020 • GATE-020. One writer, up to two independent readers at a time, one per role, depth one. The Stage 1 rules and [procedure](workflow.md) still apply. This revision adds review tooling only. Preserve all frozen inputs including AGENTS.md. No app, worktrees, builders, provider calls, Git changes or further rollout are implied by this guide.

## Review workflow

1. Main reconciles owner scope, task, acceptance checks, paths, previous gates and a trusted revision. Before dispatch and each repair check the [risk budget](workflow.md). Unknown metrics stay unknown. Use main alone for small nonsensitive tasks. When scope is unclear provide Explorer the minimum authorized inventory for a path map.
2. Use the roles under .codex/agents only in independently enforced read-only sessions. Send a bounded packet with task, requirements, contract, exact paths, test expectations, sanitized diff, evidence and response format. Exclude writer reasoning and all secrets. Run sequentially when isolation or limits are uncertain. Never give readers Git, shell or write authority. Role text alone cannot enforce confinement.
3. Medium and risky work requires reviewer findings. Sensitive work also requires security_reviewer findings. Supply each with the same revision. Capture severity, file, reproduction, required fix, missing checks and retest. Main resolves findings, refreshes the revision and requests fresh independent review. Archive safe evidence outside writable scope. Reconcile all open findings before promotion.
4. The independent operator validates results against actual agent identities, diff and test output. The local reviewGate checks distinct roles, writer exclusion, exact revision, zero open findings, PASS and evidence digest shape. It cannot authenticate reviewers on its own. A successful Stop event grants no approval. Missing evidence or broken hooks leave promotion closed.

## Activation evidence

SESSION-008 resolved the earlier trust warning. Codex 0.177.3 listed all four project commands as trusted and enabled. A read-only Explorer session and the opt-in event smoke passed. The latter checks command identity, matcher, deadline, normal and denied tool calls, subagent and parent completion and numeric telemetry. The timeout control interrupts a disposable child process. Automatic repair remains unprovisioned. An approval does not apply to unrelated commands or future hooks.

Use node scripts/verify-workflow.mjs at this activation checkpoint. For a separately authorized live repeat with the Windows npm Codex installation, run node scripts/verify-activation.mjs --approved-live from the project root. This consumes Codex usage. The earlier verifier below targets historical commit 9bc737d only.

## Turn diagnostics under REV-004

Run `node --test tests/stage2/stage2.test.mjs tests/turn-activity.test.mjs` for the offline cases. The opt-in live check separates a conversational question, a PR title using Git status, one harmless denied command and Explorer delegation into four turns. Check the actual event results before reporting activation. The updated workflow verifier pins the reviewed sources and expects completed SESSION-011 evidence. The prior verifier remains available at 5e9eb9b.

An ordinary completed turn without a bound task can finish quietly when it only used recognized inspection commands. Examples include `git status --short` and `git diff --stat`. Unknown arguments, denied calls, edits and test commands require verification. A reviewer needs its own completed request with no flagged activity. The ignored turn-activity directory stores empty markers keyed by hashed identifiers. No prompt wording is used to classify work.

A warning means the workflow lacks verified evidence for the observed work. Check approval, test results and scope before continuing. Silence grants no permissions. Keep the project protections enabled and never commit local installation patches.

## Activation boundary

Start from the repository root. Inspect .codex/config.toml, .codex/hooks.json and commands in scripts/hooks/ before trusting any project configuration. Do not bypass or silently change project trust. Verify [Codex hooks](https://developers.openai.com/codex/hooks/) and [agent configuration](https://developers.openai.com/codex/subagents/) against the installed client. The CLI smoke on Windows returned CONFIG_OK but explicitly disabled project configuration. Review project trust and /hooks locally before use. In a disposable trusted session, verify the role list, concurrency, actual matchers, shell and patch denials, planning no-op, no malformed continuation, timeouts, event identity and counter fields. Keep automatic repair off until confirmed. Hook failures invalidate evidence. Reconcile through independent checks and owner review.

| Event | Budget | Local contract |
|---|---|---|
| PreToolUse | 5 s | Deny recognized unsafe Git, credential output, source heredoc, migration, deployment and protected edit requests. No interactive approval through denial. |
| SubagentStop | 90 s | Read-only roles finish without continuation. No builder checks until separately approved. |
| Stop | 30 s | Inspect the operator's current mandatory evidence and approval, verify review metadata, allow at most one focused continuation per eligible turn. |
| PostModelRequest | 3 s | Record available nonnegative counters only, with task or unassigned and hashed model and agent. No transcripts. Advisory only. |

PreToolUse is a conservative filter on the supported tool names. Indirect scripts and other tools can escape matching. Require sandbox, restricted credentials, path verification and trusted CI. No migration or deployment exception is enabled. Run verification separately from the hooks.

## State and recovery

No approval or automatic repair is provisioned. All local state belongs in ignored .agent-runtime/. Never stage it. At authorized task start the coordinator calls initialize(home, task) once. Keep the same ledger across chats and agent replacement. A missing ledger during recovery, malformed data or lock contention stops repair. Never reset a counter to clear a failure. After a crash an operator must establish that no process holds the lock, reconcile the ledger, any partial write and tracker with the last reservation, then clear only the stale lock when safe. Uncertain state remains blocked.

The operator controls JF_OPERATOR_APPROVALS, an absolute directory outside the repository inaccessible for writes by agents. Only configure it in an environment enforcing that boundary. Match .agent-runtime/task-state/<sha256(session_id)>.json with an external file of the same name containing sha256 of the UTF-8 JSON.stringify serialization of the parsed state. No raw session ID, prompt or credential. Validate the session, turn, task, current diff, approval, ledger, evidence, reviewer identities and caps independently before issuing this per-turn receipt. Withdraw it on change or cancellation. Never allow an agent to issue its own receipts.

See tests/stage2/stage2.test.mjs for synthetic packets only. Required fields include task, sessionHash, turnHash, mode, scopeApproved, gate, trackingSynced, hookHealthy, mandatoryEvidence and check. PASS uses writer, revision, risk, sensitive and reviews with role, agent, revision, result, openFindings and evidence hashes. FAIL requires LOCAL_ASSERTION, repairAuthorized, budgetAvailable and a stable failureId. Provide no approval for planning or missing prerequisites. Unbound or untrusted state cannot request repair. A Stop decision of block asks Codex to continue. A diagnostic without this decision means stop and report. No subagent can request a repair here.

The durable ledger reserves up to three rounds total by exclusive lock and atomic rename. It hashes failure IDs and agent IDs. Repeated failure stops early. Count manual and automated attempts together. Check tracking and actual evidence again after each repair. This design applies only to one checkout.

## Reproduction

Run from the root using Node 24 and full Git history. Ordinary verification issues no model requests.

```powershell
node --test tests/stage2/stage2.test.mjs
node scripts/evaluation/compare-baseline.mjs docs/agentic/stage2-results.json
node scripts/governance/verify-stage2.mjs
```

The Stage 1 runner targets its original checkout at 28eac6a. The successor validates frozen Stage 1 assets and historical tracking, actual product rows, Git policy, exact change scope, current tracking, tests and stored measurements. That pre-activation revision expects a closed activation gate. A local pass is not trusted CI. Review from an independent trusted copy before promotion.

## Comparative experiment

Two paired repetitions with gpt-6-luna, same default effort, alternating arm order, eight closed synthetic packets and zero tool calls. The CLI ran in an empty temporary directory using ephemeral read-only sessions. Roles were supplied as text. Inherited client settings and session overhead contribute to counts. This tests triage decisions without live hook dispatch or coding. It cannot measure real integration, hidden defects, parallel throughput or production performance.

| Arm | First | Follow-ups | Final | Time by pair (seconds) | Input | Output | Cached input | Reasoning output |
|---|---|---|---|---|---|---|---|---|
| Single | 14/16 | 2 | 16/16 | 29.509, 26.693 | 75,520 | 1,581 | 15,616 | 1,469 |
| Specialists | 15/16 | 1 | 16/16 | 33.882, 45.305 | 132,295 | 2,180 | 46,592 | 2,048 |

The initial comparator exited 1 on EVAL-001. Three answers also selected option d, which says two parameters are kept without specifying whether others are removed. Preserve this ambiguity for owner review. After the initial failure, both arms received one identical feedback rule on misses only, with no disclosed answer. The same key and roles applied to all responses. No initial failures were dropped. See [first sample](stage2-first.json) and [final sample](stage2-results.json). Total input plus output was 1.74× baseline. Elapsed serial time rose from 56.202 to 79.187 seconds. No claim of efficiency gains. Metrics are per session, with several cases grouped. No observed synthetic disclosure or continuity miss. Concurrency, integration and merge outcomes remain unmeasured.

For a separately approved fresh experiment use node scripts/evaluation/run-evals.mjs --approved-codex-trials with the authenticated Codex CLI. On Windows the launcher expects the npm installation under APPDATA. It writes a new ignored report. The historical follow-up used --repair-first-sample once. Do not repeat to pick better scores. Freeze the full evaluator and protocol independently before a promotion trial. The local input digest and recorded samples establish reproducibility of scoring only. Hosted protection remains unverified. The first sample predates live activation.
