# Development storage

## MOD-04.01 • Isolated storage verification

SESSION-047 • The legacy-upgrade run passed the forced 009 suffix rollback, populated 008 upgrade, restricted permissions, child rollback, contention, history, replay and restart cases. Original migration receipts and 009 bytes are unchanged. Measurements use disposable PostgreSQL 18 and Redis 8 only. No persistent database was upgraded.

## MOD-04.01 • 009 installed locally, partial evidence

SESSION-041 • 009_website_management.sql SHA-256 10f3e71d3a2b4d5151004501468387bf33a5f18151514ece0ae6197979306362. Disposable fresh install, populated upgrade, suffix rollback and replay passed before HTTP integration. Historical validators run unchanged on 008. The upgraded schema has 28 repository routines, including three private helpers and restricted website_read, website_lock and website_write. The original edit_source signature remains for equivalent child sets. The API must validate evidence outcomes before calling the write routine. No persistent database was upgraded. GATE-005 remains open pending full verification.

## MOD-03.01 • 008 verified in disposable databases

SESSION-038 • The installed 008 and harness pin match the reviewed digest below. The ordered runner passed fresh install, populated upgrade from 007, rollback and legacy isolation. TEST-095 rejected settlement after waiting beyond the independent maintenance deadline with JF001. The valid control committed once. No persistent database was modified.

SESSION-037 • The proposed 008 replacement and its matching verification pin use SHA-256 a8a347d3febc2216658f7fae47fbbe4151ce0610c3d7fa5adb52edb1013c4dad. Claim checks its absolute deadline and new lease after lock waits. Transition locks the maintenance operation, verifies the originating operation, category, cap and fence, and checks the authorization, deadline and both original and current lease times after quota work. Expiry raises JF001 and aborts all settlement writes. Only replace the unpublished fixture version. Do not change checksums on persistent databases.

SESSION-036 • Ordered migration, populated 007 upgrade, rollback, replay and legacy isolation passed in disposable databases. The installed SQL matches the candidate digest below. TEST-095 exposed BLK-018 in execution.transition. SETTLE checks maintenance_operations before execution.resolve locks the quota window. Its final guard must also enforce the independent maintenance fence, lease and deadline after waits. Do not apply this migration to persistent data.

Keep 001–007 immutable. The queue extension must remain inert without administrator enrollment in the disposable test database. Preserve 006 intent ownership and unique logical generation. Pair DB-generated UUID fences with a monotonic epoch. Recover pending and acknowledged intents from SQL. Bind settlement evidence to attempt identity and preserve unresolved remote exposure. See [LLD](lld.md) and [acceptance](testing.md). No persistent rollout.

SESSION-035 • Candidate 008 LF SHA-256 85ca0a45ea98f94267635285163e137d64501444624900133a98b28b09ecfa36. The isolated harness compiled it in a transaction over populated 007 and checked effective grants, ownership and recovery. The execution schema links delivery generation one through a restricted fixture trigger and later generations through the scheduler. Startup rechecks up to 96 open, unclaimed actions. A prior reserved local permit can be extended only for the same unreleased attempt and fence. Verify the installed migration through the ordered runner before release. No application startup DDL.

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
