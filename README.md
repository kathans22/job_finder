# Job Finder

[![PH-03 foundation CI](https://github.com/kathans22/job_finder/actions/workflows/ci.yml/badge.svg?branch=feature%2Fph03-queue-foundation)](https://github.com/kathans22/job_finder/actions/workflows/ci.yml?query=branch%3Afeature%2Fph03-queue-foundation)

Job Finder is a local, single-owner workspace for organizing a job search. The long-term goal is to turn a job seeker's preferences into a reviewable set of new job links, with explicit control over sources, private data and provider costs.

**Early development.** You can sign in, explore the workspace and inspect service health. The worker runs synthetic fixtures only. Live job search, resume processing and application submission are unavailable. No provider account or API key is needed.

[Verified PH-03 source](https://github.com/kathans22/job_finder/tree/feature/ph03-queue-foundation) · [Development plan](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/development_plan.md) · [Progress](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/tracking/progress.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## Why build this?

Job seekers repeat searches across sites, revisit the same listings and lose track of which links are new. Handing a resume to several services also makes it hard to tell where personal information went or how much a search cost.

The proposed workflow lets a job seeker choose trusted sites, inspect generated queries, approve a bounded search and export new links. Contributors can already test persistence, failures and recovery with local fixtures. That gives future provider adapters a common set of safety checks.

## What works today

| Stage | Scope |
| --- | --- |
| Verified through PH-03 | React workspace shell, owner sign-in and sign-out, protected status panel, PostgreSQL migrations 001–008, restricted repositories, quota accounting primitives and synthetic queue recovery. |
| In progress locally, PH-04 | Website registry storage and API, offline URL rules, revision checks and archive/restore. Backend verification is blocked on a Redis socket check. The Websites form has not started. |
| Planned | Profile and resume tools, provider settings, query preview, bounded search, deduplication, spreadsheets, email, history and scheduling. |
| Deferred | Live test-search preview, named presets, manual link annotations and other [future requirements](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/requirements.md). |

The badge covers the PH-03 branch only. See the [successful job](https://github.com/kathans22/job_finder/actions/runs/51938340197/job/160582925503) for commit `2fddecd`. The [PH-03 handoff](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/tracking/session_handoff.md) records **19 of 46 mandatory tasks verified** across 6 of 25 modules and 4 of 18 phases. PH-04 has not passed GATE-005.

## Architecture

```mermaid
flowchart LR
    Owner["Owner browser"] --> Web["React workspace"]
    Web -->|HTTP on loopback| API["Express API"]
    API -->|Restricted role| DB[("PostgreSQL")]
    API -->|Readiness and status| Cache[("Redis")]
    Worker["Fixture worker"] -->|Leases and receipts| DB
    Worker <-->|BullMQ jobs| Cache
    API -.-> LLM["Planned LLM adapters"]
    Worker -.-> Search["Planned search adapters"]
```

Solid edges show the local foundation. Dotted edges show future integrations. PostgreSQL stores durable state and dispatch intent. Redis carries queue messages. Workers check ownership before writing results, and maintenance can reconcile unfinished work after a restart. See the [high-level design](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/hld.md), [low-level contracts](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/lld.md) and [storage notes](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/database.md).

### Provider design

The design separates language models from search. A model connection would generate structured queries using an explicitly mapped model and credential. A search adapter would translate an approved query only when its verified capabilities support the required host and path restrictions. Returned links would still pass local checks.

The current baseline is `FREE_ONLY` with zero configured providers. Storage and tests cover credential ownership, quota reservations and settlement. Future routing must keep secrets on the server, reserve shared quota before dispatch and retain uncertain charges until reconciled. An exhausted route may wait for reset or use another approved, compatible free route. A new key cannot bypass a shared limit. See the [provider rules](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/rev-005-review.md).

### Security and performance

- Keep all services on a trusted machine. The API checks host, origin, session and CSRF tokens. A new sign-in replaces the previous session. Redis has no authentication in this local setup.
- Separate migration and runtime database users. Keep resumes, secrets, cookies and request bodies out of logs and issue reports.
- Bounded pools, timeouts, queue concurrency and recovery checks limit resource use. The [performance notes](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/performance.md) distinguish measurements from targets. PH-04 performance review is ongoing.

## Run the local foundation

Use Node.js **26.15.1** (tested with npm 11.21.3), Git and Docker with Compose v2. Use the PH-03 branch for the application. The default branch contains the project overview and earlier governance work. The design and test links point to the matching PH-03 revision.

### 1. Get the verified baseline

```sh
git clone --branch feature/ph03-queue-foundation https://github.com/kathans22/job_finder.git
cd job_finder
git rev-parse HEAD
```

Confirm the result is `2fddecda7ef9305dd214c0493ad79845f19288cf` before installing dependencies. If the branch has moved, check the newer revision and its CI before continuing.

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

The remaining steps assume a new, dedicated local Compose project. Check that ports 5433, 6380, 3000 and 5173 are available. Never reuse another project's database.

### 2. Configure separate process environments

Use a private environment manager or prompt. Avoid shell history and shared configuration files. [The example](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/.env.example) contains blank sensitive fields and illustrative settings, including some reserved for future phases. It is not a ready-to-run configuration.

| Variable | Process | Value or purpose |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | Compose | Fresh random URL-safe admin password. Reuse the volume's original password on restart. |
| `POSTGRES_DB` | Compose | Leave at `job_finder` for development. |
| `DATABASE_URL` | Migration or API | `postgresql://<role>:<password>@127.0.0.1:5433/job_finder`. Use separate credentials as described below. |
| `REDIS_URL` | Migration and API | `redis://127.0.0.1:6380` for the included Compose service. |
| `JOB_FINDER_PASSCODE` | API only | Private, randomly generated passcode of 16–256 characters. Restart the API to rotate it. |
| `PORT` / `ALLOWED_ORIGIN` | API | Defaults are `3000` and `http://127.0.0.1:5173`. |
| `VITE_API_URL` | Web | Optional public API origin, default `http://127.0.0.1:3000`. Never put secrets in Vite variables. |
| `SEARCH_HTTP_ATTEMPT_CAP` | Backend | Integer from 1 to 300, default 300. Setting a cap does not enable live traffic. |

Leave the example's deployment, storage, Excel, encryption, query-limit and scheduler fields unset. They describe future settings. The isolated runner supplies its own test database, `NODE_ENV`, `JF_QUEUE_NAMESPACE`, `JF_QUEUE_BINDING` and `JF_FIXTURE_KEY`. Never reuse those inputs outside a test.

### 3. Start storage and apply migrations

In the Compose terminal with `POSTGRES_PASSWORD` set, run the following commands.

```sh
docker compose up -d --wait
docker compose exec postgres psql -U job_finder -d job_finder
```

Only on a fresh cluster, create the restricted role in the interactive PostgreSQL shell. Supply a different, randomly generated URL-safe password at the prompt.

```sql
CREATE ROLE job_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password job_runtime
\q
```

If a role already exists, check its ownership and [the storage procedure](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/database.md) before proceeding. In a separate administrative terminal, set `DATABASE_URL` for `job_finder` and set `REDIS_URL`. Run `npm run db:apply`. Close that terminal when the migration completes.

### 4. Sign in

In a fresh terminal, set `DATABASE_URL` for `job_runtime`, `REDIS_URL` and `JOB_FINDER_PASSCODE`. Start the API with `npm run dev:api`. In another terminal without backend secrets, run `npm run dev:web`.

Open [the workspace](http://127.0.0.1:5173) and sign in. Check [liveness](http://127.0.0.1:3000/api/health) and [readiness](http://127.0.0.1:3000/api/health/ready). An offline worker is expected outside the test harness. See [API behavior](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/api.md).

Sign out when finished. **If sign-out cannot be confirmed, restart the API before leaving the machine.** Reloading can reuse a surviving session. Stop the app processes with Ctrl+C and use `docker compose stop` in the Compose terminal. Volumes persist.

## Stack and repository map

These paths refer to the [PH-03 application checkout](https://github.com/kathans22/job_finder/tree/feature/ph03-queue-foundation).

| Path | Contents |
| --- | --- |
| `frontend/` | React 19, Vite, Tailwind CSS, React Router, TanStack Query and Axios |
| `backend/src/` | Node 26, Express 5, TypeScript, PostgreSQL repositories and BullMQ worker |
| `backend/migrations/` | Ordered SQL migrations for PostgreSQL 18 |
| `shared/types/` | Shared TypeScript and Zod contracts |
| `tests/foundation/` | Disposable PostgreSQL and Redis 8 integration checks |
| `scripts/`, `evals/` | Verification tooling and historical evaluation manifests |
| `docs/` | Decisions, requirements, design, test evidence and handoffs |

## Development and verification

From the repository root, use `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build` for focused checks. `npm run format` rewrites application sources. `npm run verify:tracking` checks the canonical records.

For full verification, stop only your own development services and confirm ports 5433, 6380, 13001 and 15173 are free. Cache the images in advance.

```sh
docker pull postgres:18-alpine
docker pull redis:8-alpine
npm run verify
```

The full suite starts and removes a disposable Compose project. It exercises dependency outages and recovery. No private specification, provider credentials or real resumes are needed for the standard suite. See [testing](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/testing.md) for evidence and limitations.

## Roadmap and community

PH-04 covers website management. PH-05–09 cover profiles, providers, queries, search and URL identity. PH-10–14 cover output, delivery, orchestration, history and scheduling. PH-15–17 cover hardening, end-to-end testing and operations. Each phase requires its own approval.

Start with [Contributing](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Reproducible bug reports, clearer setup instructions and synthetic test cases are especially useful. Please follow the [security policy](SECURITY.md) for sensitive reports.

## License and acknowledgements

Job Finder is licensed under the [MIT License](LICENSE). Copyright (c) 2026 Kathan Shah. Third-party components retain their respective licenses.

Job Finder builds on the work of the Node.js, TypeScript, React, PostgreSQL, Redis and BullMQ communities. The dependency manifests and lockfile record the packages used in this checkout.
