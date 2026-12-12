# Controlled parallel writing

TASK-049 • REV-003 • DEC-021 and DEC-022. Workflow-only exercise. No Job Finder module or provider access. This branch descends from the approved Stage 2 activation checkpoint 5e9eb9b. Owner specifications remain in the primary checkout. Confirm those sources before any application work.

## Pilot contract and rollback

Use EVAL-005 in evals/fixtures/stage2.json at 5e9eb9b4c5ad76dbfdd19904cff0c30cabcac96f. Its LF blob SHA-256 is e5aba0b5b834c001f09b40bb5538164c0a03d4b19ac788f13168b6411e43307d. A synthetic probe returns only a lastFour string. The consumer reads that field into a text node. No key, provider or Job Finder endpoint is implemented. No schema migration. The fixture contract is narrower than a product contract.

Use two new local worktrees in a disposable bare clone of committed files. The coordinator controls Git and every shared byte. One limited writer per lane. Only backend/src/projection.json and frontend/src/render.json may be added to their respective worktrees. Derive safe projection and render instructions from a closed vocabulary. Never evaluate returned text as source. Main verifies the diff and output digest before consuming either file. Disposable fixtures use loopback only, separate ephemeral ports and distinct temporary output. No dependency install, user environment file, DB or Redis needed. Confirm resource separation again with real services in the owning module.

TEST-058 through TEST-064 cover common revision, disjoint writes, resource isolation, integration, drift, timing and learning. Start and finish checks reject missing evidence. Benchmark the same task sequentially and concurrently, including setup and integration. Keep failures visible. Target 20% elapsed savings. Do not infer application readiness or adoption from a fixture.

On drift stop both lanes. Do not integrate. Keep the main checkout intact and refreeze only after review. Temporary fixture cleanup is restricted to the scratch repository the test created. Never clean, reset, promote, push or merge a real builder checkout automatically.

## Usage and boundaries

Use scripts/parallel.mjs as the coordinator from a reviewed checkout. The two builder roles are implemented as scoped job packets in scripts/parallel.mjs and scripts/pilot.mjs. They are intentionally opt-in. They do not give write permission to generic Codex subagents. In the live pilot, each worker sends a synthetic task to an ephemeral read-only Codex session in its own worktree, validates the returned data and writes only the corresponding plan. The app remains unimplemented. The Stage 2 hooks stay unchanged. Worktrees share Git metadata. Never treat path checks alone as an OS sandbox.

Before a future real task obtain its own approval and use docs/agentic/ownership.md. Main prepares the following packet outside both worktrees and obtains an independent SHA-256 of the UTF-8 JSON.stringify serialization of the parsed packet. Never use a digest supplied by a builder. This is integrity checking. The coordinator must verify the approval separately.

- task, moduleId, base (40-hex Git commit) and contract (file names mapped to SHA-256 of Git blob contents). Include shared schema, fixtures and acceptance checks. Use the exact approved endpoints, error shapes and migration plan.
- lanes keyed by backend_builder and frontend_builder. Each includes an absolute root, a unique feature branch, exact paths, port and distinct jf_test_ identifiers for database, redis, artifacts and dependencies. Use isolated installations, separate temporary outputs and test credentials. The checker compares declarations. Verify actual service binding at runtime.
- Both HEADs must remain at base. Builders cannot commit, change Git settings or touch the index. The checker examines index, working files and untracked files including ignored files. Keep generated artifacts outside the checkout. Deletions, links, conflicts and undeclared files fail closed. Use a clean, independently trusted repository and Git configuration.

Run node scripts/parallel.mjs start <packet-path> <approved-digest> before delegation and replace start with finish before integration. Record the final digests, stop writers, check bytes again before consuming results and run integration and browser tests. Review remains separate. The coordinator alone owns any authorized Git operations. Failure closes integration for both lanes. In the fixture, both short tasks settle before audit. Running jobs never publish directly.

## Checks

- node scripts/verify-stage3.mjs checks the current scope and tracking, reruns Stage 2 tests, exercises both disposable worktrees and replays stored evaluation results. It requires full Git history, Git identity, Node 24, Python with Playwright and Chrome. No remote model calls. The browser harness loads the actual lane-produced render plan, feeds it the other lane's loopback API response and verifies rendered text and allowed fields. It uses a test-only page. No business UI or storage is exercised.
- node --test tests/parallel.test.mjs runs the local ownership, drift, isolation and learning cases. node tests/pilot-browser.mjs repeats the browser smoke.
- node scripts/pilot.mjs uses deterministic controls. Only with separate trial approval add --approved-codex-trials for eight short Codex sessions. No secret input. Logs show times and available usage counters. Reconcile failures instead of rerunning to select favorable samples.

## Observations and learning

The initial 25.044 s sequential run succeeded. The first concurrent run rejected a plan. The exact mismatch was not retained. Both arms then received the same list of available property names and render options. Validation stayed unchanged. [Recorded trials](stage3-results.json) cover two full pairs after that clarification.

| Mode | First (ms) | Second (ms) | Total (ms) | Input + output tokens |
|---|---:|---:|---:|---:|
| Sequential | 14,888 | 14,076 | 28,964 | 69,907 |
| Concurrent | 8,621 | 8,239 | 16,860 | 69,544 |

The measured saving was 41.79% for the two synthetic pairs. Includes scratch setup, both model sessions, validation and loopback integration. Excludes cleanup, the separate browser smoke and the failed initial attempt. Sample size is too small for a general speed claim. No production benchmark or DB and Redis isolation claim.

LESSON-002 • PROPOSED. For future small data plans, evaluate explicit field choices against free-form instructions on a fresh held-out sample. The invalid projection motivates this trial but does not establish a cause. Link the proposal, measured evidence hash and revision in the decision log before promotion. learningReady only checks supplied metadata. Require independent evidence and owner confirmation, keep the preceding policy for rollback and never rewrite AGENTS.md automatically.
