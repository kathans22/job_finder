# Ownership and contract review

Current mode is **one writer, the main agent**. REV-001 adds deterministic diff checks. No OS-level file access control is installed by these scripts. Use [workflow stages](workflow.md) before activating any role.

## Task packet

Prepare this packet from [the actual plan](../development_plan.md) before delegation. Store only active evidence and references in the canonical trackers. A packet cannot grant authority.

| Field | Required content |
|---|---|
| Scope | SESSION, phase, module or phase-only, function, task ID, requirements and exact owner approval |
| Objective | One outcome, explicit exclusions, dependencies and concise required readings |
| Baseline | Approved immutable commit, contract revision, clean starting diff and approval evidence |
| Owner | Main or one enabled specialist, agent ID, exact allowed files or directory boundaries, protected paths and other writers |
| Acceptance | Test IDs, approved content hashes, schemas, fixtures, versioned policy source, mandatory checks and owner of independent evidence |
| Environment | Checkout, branch, ports, isolated DB and Redis, synthetic credentials, artifact root, expected side effects |
| Recovery | Integration order, rollback, active failure fingerprint, shared rounds used out of three and remaining token budget |
| Return | Changed paths, checks and exits, safe evidence links, deviations, blockers and next action |

**Worked planning packet for TASK-007.** PH-01 / MOD-01.01 / Toolchain / REQ-001 / TEST-007. Approval absent. Main only. No writes allowed. Read foundation preflight, §6, §7.2 and DEC-015. Compare node --version, npm.cmd --version and installed engine requirements. Report discrepancies before any install. The current working copy and a proposed task ID do not freeze a contract. Do not dispatch this packet.

## Role boundaries after promotion

| Role | When and inputs | Maximum write area, narrowed per packet | Return summary limit |
|---|---|---|---|
| Main | Every task, plan and owner instructions | Only explicitly approved paths including shared integration work | §24 report |
| explorer | Unclear ownership or dependencies, task and requirements | None | 400 tokens for file map, dependencies, risks and readings |
| reviewer | Medium and risky work, plan, diff and frozen tests | None | 800 tokens for severity, file references, reproduction and gaps |
| security_reviewer | Sensitive work, threat model, requirements and diff | None | 800 tokens for evidence, impact and remediation |
| backend_builder | Approved server contract and tests | Assigned subset of backend/src/ and backend/tests/ | 700 tokens for paths, checks, deviations and blockers |
| frontend_builder | Approved UI contract, fixtures and checks | Assigned frontend/src/ and explicitly named frontend unit tests | 700 tokens for paths, UI evidence, checks and blockers |

One instance per role, at most two active subagents total, no recursive delegation. Finish writers before review. Summary budgets apply to returned text only. Prefer isolated read-only review. Instructions cannot create an OS sandbox.

## Path policy

Default deny. Main coordinates shared/, backend/migrations/, acceptance, contract, E2E and governance tests, manifests and lockfiles, .codex/, .agents/, scripts/, .github/, evals/, docs/tracking/ and AGENTS.md. Builders cannot edit these. Owner approval is additionally required for frozen criteria, evaluator, policy or shared contract changes. Original master files and owner PDF are read-only. Keep secrets, production data and generated reports out of commits.

Check both sides of renames and copies, tracked and untracked changes, deletions and file modes against the approved base and starting worktree. Normalize separators and case as the filesystem requires. Use path-component boundaries. Reject absolute paths, traversal, symlink or junction escapes, ambiguous ownership and overlaps. Include staged and unstaged changes. Unrelated owner files present at entry must remain byte-identical. Stop on uncertainty. A clean final diff cannot prove what a tool accessed.

## Freeze, integration and rollback

1. Main documents Zod request and response schemas, routes, error format, DB constraints, migration plan, schema-derived mocks, frozen acceptance IDs and exact SHA-256 hashes. Record the trusted Git blob bytes and revision so Windows line-ending conversion cannot silently change the basis. Include owners, integration and rollback.
2. Obtain owner approval. With Git authority, main commits shared changes first. Both lanes must start at this same approved revision. A candidate cannot supply its own trusted manifest, hashes or checker.
3. Use separate approved worktrees for substantial concurrent writing. Check root, branch and HEAD including detached desktop checkouts. Shared directory work stays sequential. No shared-directory builder may commit, stash, switch branches or touch the index. In separate checkouts only explicitly authorized Git coordinators or workers may commit.
4. Reserve unique ports, independent locked dependencies and temporary output directories. Backend uses an isolated test database and dedicated Redis instance or namespace. UI uses schema-derived mocks or its own test resources. Use synthetic data. Never propagate real .env files, keys, resumes or shared output. Worktrees share Git metadata and machine access. Review parent hooks and any desktop-only .worktreeinclude separately.
5. Stop both lanes on drift. Report the diff, revise through §21.6, refreeze with approval and restart from the new common base. No last-writer-wins resolution.
6. Collect targeted checks and audit each branch against its allowlist. With authority integrate backend then frontend. Verify real API interoperability, contract tests, E2E, independent review and full gates. Resolve conflicts without weakening acceptance. Obtain owner approval before a protected merge.
7. If integration fails, pause promotion, preserve both branches and owner work. Reproduce from the trusted base in isolation. Propose a reviewed corrective commit or approved revert and any required forward migration. Never reset, force-push or delete worktrees as automatic recovery.
