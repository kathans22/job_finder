# Job Finder

Local foundation in progress. The dashboard links to six preview pages. No account, provider or API key is needed. Access control is pending. Keep all services on loopback.

Use Node 26 (tested with 26.15.1 and npm 11.21.3). From the repository root run `npm ci --ignore-scripts` and `npm run dev:web`. Open http://127.0.0.1:5173. The shell works without an API. The status button retries liveness.

For local infrastructure set a fresh random URL-safe POSTGRES_PASSWORD in a dedicated Compose terminal. Keep credentials private. Use the same local password when reusing the PostgreSQL volume. Set up the separate runtime user as described in [storage](docs/database.md).

Run `npm run dev:api` in the runtime terminal. The API listens at http://127.0.0.1:3000. Stop with Ctrl+C and `docker compose stop` in the Compose terminal. Volumes persist. Only use trusted local machines. Redis is loopback-only without authentication.

Run `npm run verify` from the root with the development services stopped. See [testing](docs/testing.md), [API](docs/api.md) and [storage](docs/database.md). Verification requires the owner-installed shared package and ledger.
