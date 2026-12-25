# Development storage

## MOD-02.02 • Restricted repository access

007_repository_access.sql follows 006. Installation requires a trusted administrator able to provision a dedicated NOLOGIN routine owner. PostgreSQL roles are cluster-wide. Fail closed on conflicting role names. Never change a pre-existing role to pass installation. Use a dedicated installation cluster and inspect grants first. Revoke public routine execution in the installation transaction. The restricted service login receives named callable signatures only. Protect the migration ledger, credential material and raw resume data. Replay skips applied files. On failure roll back the suffix. For applied changes use only an approved forward correction or tested isolated restoration.

The 007 contract adds a profile revision, required mode scope count, explicit verified-free scope bounds, concurrency limits, attempt settings and credential configuration versions, authorization bounds and debit pricing references. Existing destinations lack the new qualification inputs and must remain ineligible until explicitly verified. Missing pricing, unsupported resets, conflicting windows and missing scope evidence fail closed. Lock the destination before changing its scope bindings, and lock the scope before editing windows. This module consumes existing windows and does not replenish balances or implement provider synchronization.

All twenty runtime functions are in the repository schema. Two helpers, owner and lease, are private. Only routine ownership receives the underlying table privileges. Installation requires an administrator able to SET ROLE to the newly provisioned owner. The original migration grants still apply to the read-only masked projection.

## MOD-02.01 migration contract

Use the existing administrator command only on an explicitly selected database. The test harness uses a disposable local job_finder_test database, never a working copy of user data. Application startup never runs migrations. The deployment owner must inventory prior ledger filenames and checksums, verify a backup and test restoration in isolation before any persistent rollout.

| Migration | Responsibility |
|---|---|
| 001_schema_migrations.sql | Existing private migration ledger |
| 002_core.sql | Profile, resume, website registry, run and URL ownership |
| 003_registry_seed.sql | Insert-only §13.3 data and initial revision |
| 004_provider_ownership.sql | Search and LLM settings, immutable bindings, credential versions and safe projections |
| 005_accounting.sql | Operations, attempts, scope windows, debits, leases and observations |
| 006_delivery.sql | Artifact, delivery, occurrence and dispatch relationships |

The foundation had only 001. SESSION-028 installed 002–006 locally and verified the ordered ledger in disposable PostgreSQL 18. Never change an applied SQL file. Keep the LF policy in .gitattributes. The approved 001 digests are 995005d3d5db8e2c0273f80cd26f4a80ab9caafdc6b786daeaa2eed88931726e (Git LF) and c66ea306fa5fd5be70536e27590ab2523dcfa006e11969212de3e3f6460819f5 (original Windows CRLF). Compare both disk and recorded digests to independent pins for this filename alone. Refuse any other value. Never rewrite the ledger to match a changed script. Stop on drift, collect only filenames and digests, preserve the database, verify against trusted Git objects and seek a reviewed forward correction.

DEC-016 stores the UTC discovery instant once in discovered_urls.first_seen_at. Reports select first_seen_at AS first_discovered_at. Repeated observations can change last_seen_at and counts only. Preserve identity and first-run provenance during retention. Replaced resume text and extracted addresses require removal under §29, without removing live references or unresolved evidence. DEC-010 retention periods are not yet active.

Start local infrastructure with `docker compose up -d --wait` in the Compose terminal. For a new development volume, open `docker compose exec postgres psql -U job_finder -d job_finder`. Create a restricted login with `CREATE ROLE job_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;` and set a fresh URL-safe password through the interactive `\password job_runtime` prompt. Never paste secrets into SQL history. Exit with `\q`.

Use a separate runtime terminal with DATABASE_URL set privately for job_runtime at 127.0.0.1 port 5433, database job_finder, scheme postgresql. Set REDIS_URL to `redis://127.0.0.1:6380`. Do not pass POSTGRES_PASSWORD to the API. Reserve job_finder for isolated administration. The verification harness provisions its own disposable users and database.

PostgreSQL 18 and Redis 8 run on loopback ports 5433 and 6380. Redis has append-only persistence and no eviction. The API uses at most four PostgreSQL clients and one lazy Redis connection. A single in-flight probe is shared and HTTP readiness waits up to 6.5 s.

The owner-installed backend/migrations/001_schema_migrations.sql creates public.schema_migrations with filename as primary key, SHA-256 checksum and applied_at. The administrative command npm run db:apply reads DATABASE_URL and REDIS_URL in the backend workspace. Use a dedicated administrative terminal with a local database owner login. The runner checks contiguous numbers and existing hashes inside a transaction under an advisory lock. SESSION-019 tested first application, replay, runtime denial, drift and rollback on isolated data only. No persistent development database was migrated.
