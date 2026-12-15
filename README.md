# CampusHub

CampusHub is a campus resource reservation system. Students browse bookable resources (study rooms, equipment), reserve a time slot, and see their active bookings. The API rejects double bookings with a `409 Conflict`.

- **Backend:** Node.js 24, TypeScript, Express 5, MongoDB (Mongoose 9), JWT bearer authentication
- **Frontend:** React 19, Vite, CSS Modules, native `fetch` (in `client/`)
- **Quality:** Jest + Supertest (in-memory MongoDB), Playwright E2E, GitHub Actions CI
- **Contract:** [`docs/openapi.yaml`](docs/openapi.yaml)

## Live System

| Item | URL |
| --- | --- |
| Backend API (Render) | https://campushub-backend-uqrq.onrender.com |
| API health check | https://campushub-backend-uqrq.onrender.com/api/v1/health |
| Screencast (5 min) | _TODO: add the public video link after recording_ |

The deployment is verified: the health check returns `200` with `database: "connected"`, and the protected reservation routes return `401` without a token. The frontend is not deployed; run it locally (see Local Setup). A healthy API answers `200` with `{ "success": true, "data": { "status": "ok", "database": "connected", ... } }`. If `database` stays `connecting`, check `MONGO_URI` and the database's network access list. Free hosting tiers sleep when idle, so the first request after a pause can take about a minute.

## Architecture

```mermaid
flowchart LR
  Browser["React client<br/>(client/)"] -->|"/api/v1 (fetch)"| Routes
  subgraph API["Express API (src/)"]
    Routes["Routes<br/>mapping + middleware"] --> Controllers["Controllers<br/>req / res, status codes"]
    Controllers --> Services["Services<br/>business rules"]
    Services --> Models["Models<br/>Mongoose schemas"]
  end
  Models --> Mongo[("MongoDB")]
  MW["Middlewares<br/>sanitize, authenticate,<br/>error handler"] -.-> Routes
```

The call direction is strictly one-way. Controllers never import models, and services never see `req` / `res`. The rules are in [`CLAUDE.md`](CLAUDE.md).

```
src/
  routes/       URL + method -> controller, middleware attachment only
  controllers/  parse input, call a service, set status, send response
  services/     business logic; the only layer that touches models
  models/       Mongoose schema + interface
  middlewares/  auth, sanitize, async-handler, error-handler, not-found
  config/       environment loading and database connection
  errors/       HttpError and factories
  types/        shared contract types (also re-exported by the client)
client/         React app (hooks -> typed API layer -> fetch)
e2e/            Playwright specs + BDD scenarios
docs/           OpenAPI, security audit, prompt trajectory report
```

### API summary

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | none | Uptime and database state |
| GET | `/api/v1/resources?type=&isAvailable=` | none | List resources |
| POST | `/api/v1/reservations` | Bearer JWT | Create a reservation (`409` on overlap) |
| GET | `/api/v1/reservations/user/:userId` | Bearer JWT | List a user's active reservations |
| PATCH | `/api/v1/reservations/:id/cancel` | Bearer JWT | Cancel a reservation |

A caller may act only on their own reservations unless their token role is `ADMIN`.

## Environment Variables

All variables are read and validated in [`src/config/env.ts`](src/config/env.ts); the process fails fast when a required one is missing. Copy the template and edit it. Never commit `.env`.

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `production` disables the in-memory database |
| `PORT` | no | `3000` | HTTP port (1-65535) |
| `MONGO_URI` | yes, unless `USE_IN_MEMORY_DB=true` | none | MongoDB connection string |
| `USE_IN_MEMORY_DB` | no | `false` | `true` runs a throwaway in-memory MongoDB seeded with starter resources. Rejected when `NODE_ENV=production` |
| `JWT_SECRET` | yes | none | HS256 verification secret, at least 32 characters |
| `SEED_RESOURCES_ON_START` | no | `false` | `true` inserts any missing starter resources after connecting to `MONGO_URI`. Existing documents are never overwritten. A real MongoDB starts with an empty catalogue, so enable this on first deploy |

Docker-only variables (read by `docker-compose.yml`, not by the app):

| Variable | Default | Description |
| --- | --- | --- |
| `DOCKER_MONGO_URI` | `mongodb://mongo:27017/campushub` | MongoDB the container connects to. Kept separate from `MONGO_URI` because the `.env` value targets `127.0.0.1`, which inside a container is the container itself. Set it to a hosted URI (for example Atlas) to skip the bundled `mongo` service |

Generate a strong secret with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.

## Local Setup: Standard Node

Prerequisites: Node.js 24 or newer, and either a local MongoDB or the in-memory mode below.

```bash
# 1. Backend
npm install
cp .env.example .env            # then set JWT_SECRET (and MONGO_URI if not using memory mode)
npm run dev:memory              # API on http://localhost:3000, in-memory DB, seeded
# or, with a real MongoDB:
npm run dev

# 2. Frontend (second terminal)
cd client
npm install
npm run dev                     # Vite on http://localhost:5173, proxies /api to :3000
```

Production-style run of the compiled API:

```bash
npm run build                   # clean rebuild into dist/
npm start                       # node dist/index.js
```

Verify it is up:

```bash
curl http://localhost:3000/api/v1/health
```

### Access tokens (reservations require one)

The API verifies bearer tokens but has **no login endpoint** yet (see [`docs/security-audit.md`](docs/security-audit.md), residual risk 1), so you mint a token yourself with the same `JWT_SECRET` as the server. The client acts as the fixed student `user-456`, so the token's `sub` must be `user-456` (or use role `ADMIN`).

```bash
node --env-file=.env -e "
import('jsonwebtoken').then(({ default: jwt }) => {
  console.log(jwt.sign({ sub: 'user-456', role: 'STUDENT' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' }));
});"
```

- **API calls:** send `Authorization: Bearer <token>`.
- **Web client:** open the app, paste the token into the **Access token** panel and press **Save token**. It is kept in this browser's `localStorage` only and is attached by `client/src/api/campushubApi.ts`. Until a token is saved, "My bookings" and booking attempts show the API's 401 message.
- Do not put a token or secret in a `VITE_*` variable; it would be bundled into the public JavaScript.

## Local Setup: Docker

Files: [`Dockerfile`](Dockerfile) (multi-stage, runs as the unprivileged `node` user, production dependencies only), [`docker-compose.yml`](docker-compose.yml) (API + MongoDB 7 with a health check and a named volume) and [`.dockerignore`](.dockerignore) (keeps `.env`, `node_modules`, tests and docs out of the image). No secret is written in any of them.

```bash
cp .env.example .env            # then set JWT_SECRET (32+ characters)
docker compose up --build       # API on http://localhost:3000
curl http://localhost:3000/api/v1/health
```

- Compose refuses to start without `JWT_SECRET` and prints a message saying so.
- `SEED_RESOURCES_ON_START` defaults to `true` in Compose, so the starter catalogue appears in the new database.
- The Compose stack runs the API only. Run the web client with Vite as shown above; it proxies `/api` to `localhost:3000`.
- Stop with `docker compose down`; add `-v` to also delete the database volume.
- To build and run the image without Compose: `docker build -t campushub-api .` then `docker run --rm -p 3000:3000 -e JWT_SECRET=... -e MONGO_URI=... campushub-api`.

> **Verification status.** The machine used for the audit has no `docker` command, so `docker build` and `docker compose up` have **not** been executed. What was verified: `docker-compose.yml` parses as valid YAML; the compiled output starts and answers `/api/v1/health` with **production-only** dependencies (`npm ci --omit=dev`), which is exactly what the runtime stage installs; and reservation routes return `401` without a token. Run `docker compose up --build` once on a machine with Docker before recording the demo.

## Deployment

### Backend on Render (Web Service)

| Setting | Value |
| --- | --- |
| Build Command | `npm install && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/v1/health` |

Render sets `NODE_ENV=production`, and npm then skips `devDependencies`. `typescript` and the `@types/*` packages that `tsc` needs (`@types/node`, `@types/express`, `@types/jsonwebtoken`) are therefore listed under `dependencies`; otherwise the build fails with `TS2688: Cannot find type definition file for 'node'`.

Environment variables to set in the Render dashboard (never in the repository):

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGO_URI` | Hosted MongoDB connection string (for example Atlas). Allow Render's outbound addresses in the database network access list |
| `JWT_SECRET` | A random string of at least 32 characters |
| `SEED_RESOURCES_ON_START` | `true` on the first deploy, so the starter catalogue exists |

Do not set `PORT`; Render injects it.

### Frontend

The client calls the relative path `/api/v1`, and the API deliberately has no CORS middleware. A deployed frontend therefore has to forward `/api` to the backend instead of calling it cross-origin. Build with `cd client && npm install && npm run build` and publish `client/dist`, plus one rewrite rule. On Vercel, for example, a `client/vercel.json`:

```json
{ "rewrites": [{ "source": "/api/:path*", "destination": "https://campushub-backend-uqrq.onrender.com/api/:path*" }] }
```

### Verify a deployment

```bash
curl https://campushub-backend-uqrq.onrender.com/api/v1/health                                    # 200, database "connected"
curl https://campushub-backend-uqrq.onrender.com/api/v1/resources                                 # 5 starter resources
curl -i https://campushub-backend-uqrq.onrender.com/api/v1/reservations/user/user-456             # 401 without a token
curl -H "Authorization: Bearer <token>" https://campushub-backend-uqrq.onrender.com/api/v1/reservations/user/user-456   # 200
```

Mint `<token>` as described in [Access tokens](#access-tokens-reservations-require-one), using the same `JWT_SECRET` as the deployment.

## Testing

| Command | What it runs |
| --- | --- |
| `npm test` | Jest unit and Supertest integration suites (in-memory MongoDB) |
| `npm run test:coverage` | Same, with coverage; threshold is 80% statements and branches |
| `npm run lint` | `prettier --check src` and `tsc --noEmit` |
| `npm run lint:security` | Build, then ESLint with `eslint-plugin-security` on `dist/` |
| `npm run test:e2e` | Playwright (Chromium and Firefox). Boots the API in memory mode with a throwaway test secret and the Vite dev server, mints its own tokens, and runs the create / double-booking / list scenarios |
| `cd client && npm run typecheck` | Client type check |

Coverage is measured over `src/services` and `src/controllers` (the configured `collectCoverageFrom`). `npm test` does not run the Playwright suite; use `npm run test:e2e` for that. E2E reuses an already running API or Vite server on ports 3000 and 5173 when one exists (outside CI), and a server started with a different `JWT_SECRET` would reject the suite's tokens, so stop local servers first.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs lint and Jest on every push and pull request to `main` / `master`. On a failing pull request, an `auto-fix` job runs a deterministic, rule-based patcher and opens a remediation PR for human review. The pipeline does not run Playwright or build the client; run `npm run test:e2e` locally.

## Security Notes

- Secrets come only from environment variables; `.env` is git-ignored.
- Bearer tokens are verified with HS256 pinned; ownership checks live in the service layer.
- Request bodies and query strings are stripped of `$`-prefixed, dotted and prototype-pollution keys.
- Full findings and residual risks: [`docs/security-audit.md`](docs/security-audit.md), [`docs/security-scan-results.md`](docs/security-scan-results.md).

## Known Issues

1. **No token issuance.** There is no login endpoint; tokens are minted externally and pasted into the client's Access token panel.
2. **Booking race.** Overlap detection is check-then-insert, so concurrent requests can double-book. A unique partial index or transaction is the planned fix.
3. **CI scope.** The GitHub Actions pipeline runs lint and Jest only (not Playwright, not the client build).
4. **Docker not executed on the audit machine.** See the verification note in the Docker section.
5. **Frontend not deployed.** Only the backend API is hosted on Render. The screencast link above is still a placeholder.

## Project Documentation

- [`CLAUDE.md`](CLAUDE.md): mandatory rules for any coding agent in this repository
- [`docs/prompt-trajectory-report.md`](docs/prompt-trajectory-report.md): how the rules steered development
- [`docs/openapi.yaml`](docs/openapi.yaml): API contract
- [`docs/security-audit.md`](docs/security-audit.md) and [`docs/security-scan-results.md`](docs/security-scan-results.md)
- [`docs/lab4-steering-log.md`](docs/lab4-steering-log.md): early steering incidents
