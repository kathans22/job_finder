# Stage 1 operating guide

REV-001 • TASK-047 • GATE-019 • one writer. The owner approved this tooling separately from the 18 application phases. It adds no application services, packages, hooks, repository protection settings or CI jobs. Do not use an application credential.

## Reproduce the check

From the root of feature/agentic-stage-1, with full branch history, Git and Node, run

```powershell
git status --short --branch
node scripts/governance/verify-stage1.mjs
```

Exit zero requires the local policy checks and both Node test files to succeed. A failure exits nonzero. No task is automatically promoted. Run on the approved owner's checkout with existing Git identity. The full check intentionally stops on a detached HEAD, unexpected branch or remote, shallow missing history, unavailable Git identity, missing evidence or changed scope. Never change Git identity to make it pass.

For targeted test feedback only, run

```powershell
node --test tests/acceptance/stage1.test.mjs tests/governance/stage1.test.mjs
```

For an inert argument check, try the following. The second invocation must fail. Neither command executes the supplied Git arguments.

```powershell
node scripts/governance/verify-stage1.mjs --inspect-action git config --get user.name
node scripts/governance/verify-stage1.mjs --inspect-action git config --local user.name synthetic
```

## What is trusted

Review the starting owner commit 9d85ab90be82e8faf4b789612e3fd2354f5d1f09 and acceptance commit be40eb2b4ee1b7ee1a933239b7fd1c325464d8e7. The latter contains the task manifest, frozen tests and synthetic fixture before implementation. The verifier reads its paths and expected hashes from those Git objects, never from a proposed replacement manifest. It compares the frozen bytes at HEAD, in the index and on disk. Only working-copy CRLF normalization is allowed for Git-tracked text. The 43 original local inputs are SHA-256 checked byte-for-byte when present. A tooling-only clone can have none. Partial source sets fail. Never run application phases in a clone missing the master specification.

For adversarial review use a **separate owner-reviewed checkout** containing the pinned verifier and tests. Verify the trusted checkout is clean and its HEAD matches the owner-selected implementation or final checkpoint. In that checkout run

```powershell
node scripts/governance/verify-stage1.mjs --candidate "C:\path\to\candidate"
```

The candidate must be a separate owner-controlled Git checkout of the same workflow branch with the approved origin and history. This mode reads tracker data, Git evidence and evaluator bytes without executing candidate Node scripts. The candidate's validator and test bytes must match the trusted checkout's HEAD. Run the suite separately in the trusted checkout. Never treat a branch's own green result as independent CI. Use an isolated environment and trusted Git configuration. Neither the argument filter nor a diff can establish what arbitrary programs did, and this tool does not intercept shell commands.

## Acceptance and limitations

| Case | Evidence required |
|---|---|
| TEST-047 | Reject edited acceptance bytes and candidate-supplied manifest changes. |
| TEST-048 | Reject attempted name or email mutations and mismatched committer. Check branch, origin, linear history and author against existing configuration and owner bootstrap. |
| TEST-049 | Check exact file allowlist, both sides of renames, index, worktree, untracked paths, ignored protected locations and intervening commits. Reject traversal and shared-file edits. |
| TEST-050 | Reject absent, skipped or failing mandatory checks, invalid claims, task mismatches, premature phase gates and wrong counts. |
| TEST-051 | Reconcile the resume record with plan, approval boundary and predecessor. Separately test an ephemeral Codex chat with the handoff only. The Node test does not start a chat. |

The software tests use synthetic failures. See [progress](../tracking/progress.md) for real executions. For the fresh-chat check, supply the latest sanitized handoff to an empty read-only Codex session. Ask for the current task, next conditional application task, allowed work and first action without revealing expected answers. Require an accurate stop on missing approval. Record unsupported model errors separately. Do not repeat model calls during automated testing.

The current stage is a bounded snapshot. REV-001 freezes SESSION-005, the 46-task product baseline and the separate workflow gate. Future changes to the schema, workflow task, allowed paths or approved resume point need a reviewed successor packet. Retain this revision for replay. Module 1.2 still owns general product validation, application verification scripts and CI. No automatic merge, stage transition, hook activation or agent deployment. Use the [evaluation plan](evaluation_baseline.md) before promoting later changes.
