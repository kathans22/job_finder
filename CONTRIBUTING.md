# Contributing to Job Finder

Job Finder is a single-owner application in early development. The most useful contributions today are reproducible reports, setup improvements and small synthetic tests. Read the [Code of Conduct](CODE_OF_CONDUCT.md) and [security policy](SECURITY.md) first.

## Before starting

1. Check the [project status](README.md#what-works-today) and [task list](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/development_plan.md). The verified application baseline is on `feature/ph03-queue-foundation`. Confirm the intended review branch with the maintainer.
2. Search existing issues. Describe the problem, affected users and a way to verify the proposed result. Use an existing phase or task ID when available. Route vulnerabilities through the private process in [SECURITY.md](SECURITY.md).
3. Discuss material design, dependency, data or scope changes before implementation. The maintainer coordinates approvals and sequencing under [AGENTS.md](AGENTS.md). A proposal does not authorize provider traffic, spending or a phase change.

Job Finder uses the [MIT License](LICENSE). Please discuss substantial contributions before submitting code. Confirm you have the right to share your work and identify any third-party material, its license and required notices. Do not upload private specifications, owner files or proprietary examples. Report a missing specification dependency instead of guessing its contents.

## Set up and develop

Follow the [local setup guide](README.md#run-the-local-foundation). Use Node 26.15.1, the checked-in npm lockfile and a dedicated local database. Keep admin, runtime and browser environments separate.

- Keep changes small and use strict TypeScript and ESM. Run Prettier and ESLint. Review any automatic formatting changes.
- Validate request and response contracts with Zod. Use parameterized queries, restricted roles and bounded operations. Keep errors safe for public display.
- For schema changes, propose a forward migration and rollback strategy. Preserve existing migration bytes, historical checks and frozen acceptance cases.
- Add a failing example or regression test where applicable. Use fictional data and mock providers. Never attach real resumes, database dumps, credentials, raw logs or private configuration.
- Update affected public docs. Maintainers handle the canonical trackers, review packets and final gate decisions through the [project workflow](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/agentic/workflow.md).

## Verify your work

Run focused tests first. The standard checks from the repository root are below.

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
npm run verify:tracking
```

Before integration, follow the [full verification instructions](README.md#development-and-verification) and run `npm run verify`. Docker must be running with the two test images cached. Check for active clients first. Never stop someone else's service, delete existing volumes or point the harness at production. For a failed check, record the command, exit code, failing test and sanitized reproduction. Call out any unavailable checks.

## Send a pull request

Use a topic branch on your fork from the agreed base. Keep commits focused, stage files explicitly and review the staged diff. Use your own existing Git identity. A subject such as `docs(setup): explain local database roles` describes the actual change. Reference existing issues or tasks in the body.

Include scope, motivation, test evidence, privacy and performance impacts, and rollback steps. For UI changes, share only synthetic examples. Check the base branch before submitting. Do not bundle unrelated cleanup, change attribution, force-push shared history or bypass reviews. Maintainers coordinate independent and security reviews, protected merges and publication separately.

Thank you for making setup clearer and failure cases easier to reproduce.
