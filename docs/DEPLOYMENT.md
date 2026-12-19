# Configuration and deployment

The project runs locally and is **not deployed** anywhere. This page collects what you need to configure it, the available scripts, how to make production builds, and what would still be needed for a real deployment.

## Environment variables

| File                  | Variable              | Description |
| --------------------- | --------------------- | ----------- |
| `.env`                | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | Docker Compose database settings |
| `backend/.env`        | `NODE_ENV`            | `development` (default), `test` or `production` |
| `backend/.env`        | `PORT`                | API port (default 4000) |
| `backend/.env`        | `FRONTEND_ORIGIN`     | Allowed CORS and Socket.IO origin(s), comma-separated |
| `backend/.env`        | `DATABASE_URL`        | PostgreSQL connection string (required) |
| `backend/.env`        | `JWT_SECRET`          | HS256 signing secret: required, at least 32 characters, placeholders refused |
| `backend/.env`        | `AUTH_RATE_LIMIT`, `AUTH_RATE_TTL_SECONDS` | Login/register rate limit per IP (default 10 per 60 s) |
| `backend/.env`        | `SWAGGER_ENABLED`     | Serve `/api/docs`; defaults to `true`, or `false` when `NODE_ENV=production` |
| `backend/.env`        | `SEED_ADMIN_PASSWORD`, `SEED_REP1_PASSWORD`, `SEED_REP2_PASSWORD` | Demo account passwords for `db:seed` (8 characters to 72 bytes) |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL` | API base URL including `/api`; inlined at build time |
| `frontend/.env.local` | `NEXT_PUBLIC_CURRENCY`, `NEXT_PUBLIC_LOCALE` | Display currency and locale (default `INR`, `en-IN`) |

The API validates its configuration at startup. It refuses to start, naming each problem without printing any value, when `DATABASE_URL` or `JWT_SECRET` is missing or invalid. Real `.env` files are git-ignored; only `*.env.example` files are committed.

## Scripts

**Backend** (`backend/`)

| Command                        | Purpose |
| ------------------------------ | ------- |
| `npm run start:dev`            | Start in watch mode |
| `npm run build`                | Generate Prisma Client and compile to `dist/` |
| `npm run start:prod`           | Run the compiled build |
| `npm run lint` / `typecheck`   | ESLint / TypeScript |
| `npm test`                     | Unit tests |
| `npm run test:e2e`             | API e2e tests against an isolated `*_test` database |
| `npm run prisma:deploy`        | Apply migrations |
| `npm run db:seed`              | Create the demo users (local databases only) |
| `npm run test:browser:cleanup` | Delete data tagged by the browser tests (local databases only) |

**Frontend** (`frontend/`)

| Command                | Purpose |
| ---------------------- | ------- |
| `npm run dev`          | Start the dev server |
| `npm run build`        | Production build |
| `npm start`            | Serve the production build |
| `npm run lint`         | ESLint |
| `npm run typecheck`    | Generate Next.js route types, then TypeScript |
| `npm run test:browser` | Playwright browser tests (needs the running stack) |

## Production builds

- **Backend:** `npm run build`, then `npm run start:prod`.
- **Frontend:** `npm run build`, then `npm start`.
- `NEXT_PUBLIC_*` values are built into the frontend, so rebuild it after changing them.
- Swagger (`/api/docs`) is off when `NODE_ENV=production`. Set `SWAGGER_ENABLED=true` to serve it anyway.
- Port 5432 already in use? Set `POSTGRES_PORT` in `.env` to another port (for example `5434`) and change the port in `DATABASE_URL` in `backend/.env` to match.

## Known limitations

**Security**
- **Token storage:** access tokens are kept in `sessionStorage`, so a script injected into the page could read them. The app loads no third-party scripts and relies on React's escaping. An httpOnly cookie would need cookie auth plus CSRF protection on the API.
- **No refresh or revocation:** there are no refresh tokens and no server-side logout. A stolen token is valid for up to one hour, but deleting or demoting a user takes effect on their next request, because the user is reloaded from the database each time.
- **Rate limiting:** limits are per IP and kept in memory. There is no per-account lockout, and behind a reverse proxy Express's `trust proxy` must be configured, or every client shares the proxy's IP.
- **Email existence is visible:** `POST /auth/register` returns `409` for an existing email. Creating a lead with an existing email also returns `409`, even when the lead belongs to another rep.
- **Deal stages:** stages can move in any direction, including from WON back to PROSPECTING. Every change is recorded in the stage history.
- **Notification metadata:** includes the IDs, never the names, of the previous assignee or owner and of the user who made the change.
- **Dependency audit:** `npm audit` reports 0 findings for runtime dependencies in both apps. 19 moderate or low findings remain in backend development tools (Jest's `glob`/`minimatch` chain and the Nest CLI), with no non-breaking fix available.

**Deployment**
- **Not deployed:** there are no Dockerfiles for the apps, no HTTPS or reverse-proxy setup, and no secret management. Only PostgreSQL runs in Docker, and only on `127.0.0.1`.
- **One API instance:** Socket.IO rooms and rate-limit counters live in process memory. Several instances would need a shared adapter, such as Redis, which this project intentionally doesn't use.
- **Socket after deletion:** a deleted user's open socket stays connected until their token expires (at most one hour). REST requests are refused immediately.
- **Frontend configuration:** `NEXT_PUBLIC_API_URL` is fixed at build time, so each environment needs its own frontend build.
- **Production setup:** the demo seed and the browser-test cleanup refuse to run with `NODE_ENV=production` or a non-local database. The seed can override the database check with `SEED_ALLOW_REMOTE=true`; the cleanup can't. Production users would need another way to be created, since there is no admin registration.
- **Branch protection:** `main` and `develop` are protected. Changes need a pull request, and the backend, frontend and browser CI checks must pass before merging. These rules apply to administrators too. No reviewer approval is required, because this is a solo project.
