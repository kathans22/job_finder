# Job Finder agent workflow

## Authority

- Follow owner-approved MASTER_DEVELOPMENT/ v3.5, approved revisions and GIT-001–008.
- Preserve that folder, both root originals and owner documents unless explicitly authorized.
- Start with MASTER_DEVELOPMENT/README.md and prompt.md. Use §26 for bootstrap.
- Read instructions.md §§1–1.1,20,23–25 and architecture.md §§7–10, always 7.1–7.2.
- Read governance/documentation_management.md §21 and governance/github_commit_push_management.md.
- Read governance/performance_and_security.md §33 including 33.4 and development/development_plan.md §22.
- Open the precise development/phases/ document. Read its mandatory references recursively.
- Before each frontend, backend, DB, business, integration or testing task, load its focused links.
- Include relevant requirements.md, technology_stack.md, business_rules/, governance/reliability_and_governance.md and deployment.md.
- Verify original context and section wording in root MASTER_DEVELOPMENT_PROMPT.md when needed.
- Use root google-job-search-guide.md per §30. Sections 13 and 15.2 govern registry and LLM examples.
- Load actual sections on demand. Never substitute filenames, prior context or summaries.
- Report missing references and conflicts. Stop affected work and use §21.4–6. Part L stays deferred.

- REV-005 requires MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md §15.3 in every phase starter and applicable module preflight. Load its dependencies before execution. No implied live approval.

## Before every prompt

- Read docs/tracking/session_handoff.md, progress.md and decision.md in that folder.
- Read docs/requirements.md, docs/development_plan.md, docs/hld.md, docs/lld.md, docs/performance.md and docs/security.md.
- Inspect actual source, schema, APIs, dependencies, evidence and CI. Preserve owner changes.
- Check Git root, branch, HEAD, staged, unstaged and untracked files, diff, redacted remotes and identity.
- Run npm run verify if available and safe. Reconcile discrepancies before editing.
- Confirm prior gates and separate owner authority for the exact phase, module, function and task.
- Use stable PH, MOD, TASK, requirement, BR, DEC, TEST and GATE IDs. Allocate a unique SESSION.
- Explain objective, layer changes, risks, dependencies, checks and meaningful Git checkpoints.
- Obtain owner plan approval for new modules and material changes. Never infer approval from a prompt template.

## Coordination

- Read [workflow](docs/agentic/workflow.md) and [ownership](docs/agentic/ownership.md).
- REV-001 authorizes Stage 1 tooling only, main writer only. No hooks, parallel writers or app changes.
- Main owns planning, shared contracts, integration, Git coordination and tracking.
- Classify small, medium, risky or parallel risky. Small tasks stay with main.
- Record exact allowed paths, exclusions, acceptance cases, trusted revision and rollback before work.
- Never let builders change shared files, governance, acceptance tests or evaluators.
- On contract drift pause affected work. Refreeze only after approved revision and impact review.
- After stage approval only, use at most two subagents, one per role, no recursive spawning.
- Give narrow task packets. Keep independent reviews free of builder reasoning. Require security review for sensitive work.
- Parallel writing requires approved independent packages in the same module and isolated worktrees.
- Separate ports, test DB, Redis, dependencies and artifacts. Never copy production data or credentials.
- Use the six procedure references in workflow.md. Do not assume future skills or validators are installed.

## During execution

- Review HLD impact and complete owning LLD before code. Check installed versions and official contracts.
- Follow §§1.1,20,22,33. Use file tools for edits. Avoid shell heredocs for source.
- Keep coding agents separate from runtime LLMs and queues. No job fetch, unapproved traffic, provisioning or spend.
- Require explicit live-test scope and cap. Use synthetic fixtures, isolated tests and mocked providers.
- Never request, log or commit secrets. No destructive action or unrelated changes without authority.
- Verify existing Git identity. Never change Git identity, even locally. Stop on mismatch.
- Apply GIT-001–008 for branch, owner attribution, explicit staging, diff review and scanning.
- No unauthorized commit or push, filler commits, forced pushes, bypasses or automatic protected merges.
- At task boundaries record progress, tests and blockers. Checkpoint before context or agent changes.
- Use monotonic IDs. Preserve decision history. For material changes assign REV and document impacts and rollback.
- Obtain approval before altering baseline. Reopen affected tasks as NEEDS_REVISION and gates on approved change or regression.
- Revalidate and recalculate. Proposals alone never supersede accepted decisions.
- Use [lessons](docs/agentic/lessons.md) and [evaluation](docs/agentic/evaluation_baseline.md) before promoting workflow changes.

## Verification and exit on every prompt

- Run targeted checks during work and full applicable gates before integration. Never weaken frozen tests.
- Share at most three repair rounds per task across agents. Stop early on repeated failures or missing authority.
- No hook can authorize work. Missing evidence, timeout or failed mandatory checks prevent VERIFIED.
- Inspect actual Git state and results even for blocked, partial, failed or unchanged work.
- Update docs/tracking/progress.md and changelog. Reconcile docs/tracking/decision.md.
- Report NO_MATERIAL_DECISION_CHANGE when applicable. Synchronize affected baselines.
- Replace docs/tracking/session_handoff.md per §21.5 with exact next task, file, check and approvals.
- Apply §§20H,21.7,23,33. Run npm run verify and npm run verify:tracking when available.
- Phase 00 is documentation only. Stage 1 is separate. Run node scripts/governance/verify-stage1.mjs for REV-001. Record actual commands, exit results, environment and evidence gaps.
- Count only current verified mandatory tasks. Approval and technical gates remain distinct.
- Complete authorized Git checkpoints and safe batch push, verify remote tip and distinguish CI.
- Record preceding observed HEAD in tracking, final result in §24 and GIT-008 report. Reconcile next session.
- Report counts, smoke steps, blockers and each tracker. Require owner approval for protected merge. Stop.

## One primary Codex chat per phase

- Never advance automatically. If incomplete, supply a current-phase continuation prompt.
- On success verify all exit criteria, synchronize trackers and finish authorized Git actions.
- Identify the next phase and first module. Supply a standalone NEXT PHASE — NEW CHAT STARTER PROMPT.
- Name exact phase file, applicable project and master paths, recursive dependencies and first task.
- Require source and Git reconciliation, previous gate checks, fresh approval, scope, verification, Git and exit rules.
- Never imply approval or execute the next phase here. Repeat through PH-17, then give completion and operations handoff.
