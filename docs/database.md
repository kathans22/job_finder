# Development storage

Start local infrastructure with `docker compose up -d --wait` in the Compose terminal. For a new development volume, open `docker compose exec postgres psql -U job_finder -d job_finder`. Create a restricted login with `CREATE ROLE job_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;` and set a fresh URL-safe password through the interactive `\password job_runtime` prompt. Never paste secrets into SQL history. Exit with `\q`.

Use a separate runtime terminal with DATABASE_URL set privately for job_runtime at 127.0.0.1 port 5433, database job_finder, scheme postgresql. Set REDIS_URL to `redis://127.0.0.1:6380`. Do not pass POSTGRES_PASSWORD to the API. Reserve job_finder for isolated administration. The verification harness provisions its own disposable users and database.

PostgreSQL 18 and Redis 8 run on loopback ports 5433 and 6380. Redis has append-only persistence and no eviction. The API uses at most four PostgreSQL clients and one lazy Redis connection. A single in-flight probe is shared and HTTP readiness waits up to 6.5 s.

The owner-installed backend/migrations/001_schema_migrations.sql creates public.schema_migrations with filename as primary key, SHA-256 checksum and applied_at. The administrative command npm run db:apply reads DATABASE_URL and REDIS_URL in the backend workspace. Use a dedicated administrative terminal with a local database owner login. The runner checks contiguous numbers and existing hashes inside a transaction under an advisory lock. SESSION-019 tested first application, replay, runtime denial, drift and rollback on isolated data only. No persistent development database was migrated.
