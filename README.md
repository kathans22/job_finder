# Job Finder

Local foundation in progress. The dashboard links to six preview pages. No account, provider or API key is needed. Access control is pending. Keep all services on loopback.

Use Node 26 (tested with 26.15.1 and npm 11.21.3). From the repository root run `npm ci --ignore-scripts` and `npm run dev:web`. Open http://127.0.0.1:5173. The shell works without an API. The status button retries liveness.

For local infrastructure set a fresh random URL-safe POSTGRES_PASSWORD in a dedicated Compose terminal. Keep credentials private. Use the same local password when reusing the PostgreSQL volume. Set up the separate runtime user as described in [storage](docs/database.md).

Run `npm run dev:api` in the runtime terminal. The API listens at http://127.0.0.1:3000. Stop with Ctrl+C and `docker compose stop` in the Compose terminal. Volumes persist. Only use trusted local machines. Redis is loopback-only without authentication.

Run `npm run verify` from the root with the development services stopped. See [testing](docs/testing.md), [API](docs/api.md) and [storage](docs/database.md). Verification requires the owner-installed shared package and ledger.

## Development standards

Use Node 26.15.1 and the checked-in lockfile. Run `npm ci --ignore-scripts` after changing branches. The three workspaces use strict TypeScript, ESM and shared Zod schemas for HTTP responses. Keep UI errors independent of server diagnostics.

| Command | Purpose |
|---|---|
| `npm run format` | Apply Prettier to frontend and backend sources |
| `npm run format:check` | Check those sources and protected shared types without editing |
| `npm run lint` | Check application and foundation test code with ESLint |
| `npm run typecheck` | Check all three workspaces |
| `npm test` | Run local fixtures, API and UI checks |
| `npm run build` | Build production bundles and check the shared package |
| `npm run verify:tracking` | Validate the Markdown records and exercise invalid fixtures without writes |
| `npm run verify` | Run the complete local suite including Docker and tracking checks |

Cache `postgres:18-alpine` and `redis:8-alpine` with Docker before verification. CI pulls the two images on its Linux runner and uses the same disposable Compose project as local verification. This lets the test stop and restart each dependency. CI does not need owner documents, installation patches, secrets or provider accounts.
