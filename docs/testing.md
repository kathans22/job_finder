# Foundation checks

## MOD-02.01 isolated acceptance

Run npm run verify:tracking then npm run verify with the pinned Node version and cached local images. The isolated harness must reject an ambiguous Docker endpoint and clean up only its own project. Do not run db:apply against personal data for acceptance.

- TEST-015 must compare ordered filenames and independent SHA-256 pins. Exercise initial rollback, real fresh migration, concurrent runners, legacy 001 replay in both directions, tamper denial, restricted runtime and late rollback with a safe retry. Preserve source edits, archives and child deletions. Race independent clients on the last active slot.
- TEST-016 and TEST-071 must test explicit owner/category/connection/version combinations and same-connection LLM mappings, negative direct SQL, masked columns, unique outbox, delivery and schedule keys. Require no canary in telemetry.
- TEST-088 must synchronize independent API and worker fixture sessions on the last shared unit and permit. Require one winner, zero loser residue, idempotent debit and settlement, retained uncertain consumption and rejection of stale work. Leave real service integration to its owning module.
- Review query plans and resource samples independently. No live traffic. Validate all results again after installing any owner-reviewed SQL.

SESSION-028 • Run `node tests/foundation/isolated.mjs --database-only --legacy-upgrade --plans` with the same prerequisites for the Windows 001 receipt, full business migration and opt-in PERF-004 sample. Omit --legacy-upgrade for the fresh database path used by the full gate. The harness owns its temporary project, roles, fixture credentials and volumes. Keep local ports 5433, 6380, 13001 and 15173 free. Observe rollback, replay, restricted reads, two independent run owners and single settlement. The quota race leaves two permit slots and one unit. The permit race leaves two units and one slot. Assert the exact unique constraint, one winner and unchanged loser counters in the latter. These SQL stand-ins do not execute application repositories or send requests.

TEST-014 • Run `npm exec --offline -- vitest run backend/tests/access.test.ts frontend/tests/access.test.tsx`, then `npm run verify`. The smoke fixture creates its own passcode and checks log redaction. With isolated synthetic settings, open /settings anonymously, sign in, reload, sign out, navigate back and confirm the private screen stays hidden. Repeat after API restart. Browser checks are separate from mocked component tests.

## Module 1.2

TEST-012 uses locked installs, ESLint, Prettier, strict TypeScript, shared schemas and production builds. The UI mock rejects with a synthetic canary. Only the offline retry action may be displayed. An injected failing transport returns a sanitized 503 under a bounded request deadline. No HTTP provider traffic is allowed.

TEST-013 runs `npm run verify:tracking` standalone and at the end of `npm run verify`. The entry point scripts/governance/check-tracking-gates.mjs reads the three canonical records, requirements and development plan. Add `--functions` to that Node entry point for a per-task report. It does not modify the ledger. A valid structural report is not proof of business acceptance or human approval.

Use one Markdown row per task and escape literal pipes with a backslash. Sections are numbered. Keep the active test evidence in progress §6 and preserve separately labeled historical results. Keep approval records in progress §10 and decision §5 in the form `Authority | SESSION-nnn | Owner | MOD-nn.nn | APPROVED`. A later REVOKED record removes authority. Main must confirm the actual owner instruction independently. Record an active invalidation in progress §8 as `Invalidate TASK-nnn under REV-nnn` and set NEEDS_REVISION until revalidated. Handoff §9 identifies the first open task with the exact row status. Revisions to the approved scope need corresponding reviewed inventory updates.

The CI job uses the local Docker socket on an ephemeral Ubuntu runner, no deployment credentials, read-only checkout permissions and a 15 minute timeout. The test fixture lifecycle is isolated from any developer Compose project. Hosted status requires a real run after authorized publication.

SESSION-019 • TEST-007–011 use Node 26.15.1 and npm 11.21.3. The owner-installed ledger and @job/shared workspace are present. A clean install resolves the lock. Tests include real Axios against Express on an ephemeral loopback port, sanitized disconnected-client handling, all seven shell routes, real infrastructure recovery, rollback injection, replay and drift. This suite does not claim browser automation, provider qualification or hosted CI.

Use Node 26 from the root. Run npm ci --ignore-scripts, npm run typecheck, npm run build and npm test. Build outputs are under node_modules/.cache/job-api and job-web until the ignore policy can be updated. A clean install removes these generated outputs.

With 5433, 13001 and 15173 free, npm run smoke checks missing configuration, a synthetic unavailable PostgreSQL listener, API liveness, concurrent degraded readiness, log markers and Vite startup. It does not launch external providers.

DEC-015 • Run `npm run verify` from the root. Use Node 26.15.1 and local Docker with postgres:18-alpine and redis:8-alpine already cached. Free ports 5433, 6380, 13001 and 15173 first. The command runs ESLint, workspace type checks, tests, offline governance regressions, offline smoke, production builds, Docker integration and shared contract checks. Module 1.2 added `npm run verify:tracking` to the gate.

The integration test creates a random local Compose project with disposable credentials and job_finder_test. It stops and starts each dependency and probes recovery without recreating the clients. A compiled API child runs with a TCP destination guard. It checks 90 requests and a 30 s event-loop sample. An injected insert failure must roll back the real runner's first table creation. Replay must preserve the ledger, the runtime login must lack ledger access, and drift must fail. Cleanup removes only this run's resources. Never supply production credentials. Missing owner-installed files prevent a pass.
