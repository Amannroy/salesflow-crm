# Configuration and deployment

SalesFlow CRM is deployed on three free plans: the web app on **Vercel**, the API on **Render** and the database on **Neon**. This page describes that deployment and how to repeat it. It also covers the configuration, the available scripts, production builds, and the known limitations.

## Live deployment

| Part | Platform and plan | Region | Address |
| --- | --- | --- | --- |
| Web app (Next.js) | Vercel, Hobby (free) | Global edge network | https://salesflow-crm-two.vercel.app |
| API (NestJS) | Render web service, Free | Singapore | https://salesflow-crm-api-vxpy.onrender.com/api |
| API docs | Served by the API | | https://salesflow-crm-api-vxpy.onrender.com/api/docs |
| Database (PostgreSQL 18) | Neon, Free | AWS Singapore (`ap-southeast-1`) | Not public |

```mermaid
flowchart LR
  B["Browser"] -- "HTTPS: pages" --> V["Vercel<br/>Next.js web app"]
  B -- "HTTPS: REST API<br/>WSS: Socket.IO" --> R["Render (Cloudflare edge)<br/>NestJS API"]
  R -- "TLS, certificate verified" --> N[("Neon PostgreSQL<br/>branch: live")]
  N -. "child of" .-> P[("branch: production<br/>clean demo copy")]
```

- **HTTPS everywhere:** Vercel and Render provide certificates. Render redirects plain HTTP to HTTPS, and Socket.IO uses `wss://`.
- **The browser calls the API directly.** The web app's address is the only allowed CORS and Socket.IO origin (`FRONTEND_ORIGIN`). Requests from other sites are refused.
- **Database connection:** the API uses Neon's direct connection (not the pooled one) with `sslmode=verify-full`. Neon refuses unencrypted connections.
- **Deployments:** Render and Vercel deploy automatically when the deployed branch changes. Render's build also applies any new migrations.

## Free-tier behavior

| Platform | What to expect |
| --- | --- |
| Render (API) | Sleeps after 15 minutes without traffic. The next request wakes it, which takes about a minute. An open Socket.IO connection counts as traffic. 750 free hours a month per account, enough for this one service. Files on disk are lost on restart; the API stores none. Free services can't run pre-deploy commands, so migrations run in the build command. |
| Neon (database) | Pauses after 5 idle minutes and wakes in about a second. Free limits: 100 compute hours and 1 GB of storage per project per month, and 10 branches. The demo uses 2 branches of about 8 MB each. Render's health check (`/api/health`) doesn't query the database, so it doesn't keep Neon awake. |
| Vercel (web app) | The Hobby plan is free for personal, non-commercial projects. Vercel builds a preview site for every pushed branch; those previews can't reach the API, because only the production address is allowed. |

No payment method is needed on any of the three.

## How to deploy it

The secrets below go only into the platforms' dashboards and into git-ignored files (`backend/.env.cloud`), never into the repository.

**1. Neon (database)**
1. Create a project in AWS Singapore. Copy the **direct** connection string of the `production` branch; its host must not contain `-pooler`.
2. Apply the migrations and create the demo accounts from your computer. Set the variables in the same PowerShell session, so the commands target Neon and not `backend/.env`:

   ```powershell
   cd backend
   $env:DATABASE_URL = "<direct connection string of the production branch>"
   npx prisma migrate deploy
   $env:SEED_ALLOW_REMOTE = "true"
   $env:SEED_ADMIN_PASSWORD = "<new strong password>"   # likewise SEED_REP1_PASSWORD, SEED_REP2_PASSWORD
   npm run db:seed
   ```

   Use new passwords, not your local ones. The seed refuses to run with `NODE_ENV=production`, and it never changes an existing account.
3. Optionally add demo records. The live demo's made-up records were created through the API itself, so every permission and transaction rule applied.
4. Create a branch named `live` from `production`, and copy its direct connection string. The deployed API uses `live`. See [Protecting the demo data](#protecting-the-demo-data).

**2. Render (API)**: New → Web Service, from the GitHub repository:

| Setting | Value |
| --- | --- |
| Root directory | `backend` |
| Build command | `npm ci --include=dev && npm run build && npx prisma migrate deploy` |
| Start command | `npm run start:prod` |
| Instance type, region | Free, Singapore |
| Health check path | `/api/health` |

`--include=dev` is needed because `NODE_ENV=production` would otherwise skip the build tools.

Environment variables:

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `26` |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | The `live` branch's direct connection string, with `sslmode=verify-full` |
| `JWT_SECRET` | A new random value (see the README), different from the local one |
| `FRONTEND_ORIGIN` | `https://salesflow-crm-two.vercel.app` |
| `SWAGGER_ENABLED` | `true`, so evaluators can read the API docs |
| `CLIENT_IP_HEADER` | `true-client-ip` |
| `AUTH_RATE_LIMIT`, `AUTH_RATE_TTL_SECONDS` | `10`, `60` |

Render sets `PORT` itself.

**3. Vercel (web app)**: Add New → Project, import the repository, set **Root Directory** to `frontend`, keep the detected Next.js settings, and add:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | `https://salesflow-crm-api-vxpy.onrender.com/api` |
| `NEXT_PUBLIC_CURRENCY`, `NEXT_PUBLIC_LOCALE` | `INR`, `en-IN` |

These values are built into the public site, so they must not contain secrets. Rebuild after changing them. If Vercel's address changes, update `FRONTEND_ORIGIN` on Render to match.

**Schema changes later:** Render's build applies new migrations to `live`. Also run `npx prisma migrate deploy` against `production`, so that a restored copy has the same schema.

## Protecting the demo data

- **Self-registered users can't touch the demo data.** Anyone who registers becomes a sales rep and sees only their own records.
- **No passwords are published.** The demo account passwords are shared privately with evaluators. Only the admin can delete or reassign records or see everything.
- **One-click restore.** The Neon branch `production` holds the clean demo data, and nothing writes to it. The API uses `live`, a child branch. To undo any changes, open the `live` branch in the Neon console and choose **Reset from parent**. This restores it to `production`'s data in seconds, and its connection string stays the same. Open connections are briefly interrupted. ([Neon docs](https://neon.com/docs/guides/reset-from-parent))

## Rate limiting behind Render

The login and registration limit (10 attempts per minute) is counted per client IP. Behind Render, every request reaches the API from Render's own proxies, so the API can't use the connection's address.

- **`X-Forwarded-For` is unsafe on Render.** Testing showed that Render's edge passes through whatever `X-Forwarded-For` a client sends:
  - With Express's `trust proxy` set to 1 hop, every request counted as a new visitor.
  - With 2 hops, a client could still pick its own IP.
  - The API therefore never reads this header.
- **`True-Client-IP` is used instead.** Render's Cloudflare edge overwrites `True-Client-IP` with the real client address, replacing any value the client sends. `CLIENT_IP_HEADER=true-client-ip` makes the limit read only that header (`backend/src/auth/client-ip.ts`). If the header is missing, requests share the connection's bucket, which is stricter, never looser. Render doesn't officially document this header, so the tests below were run against the live API. ([community header test](https://github.com/johnbeynon/header-test))

Tested on the live API on 2026-12-20, each test in a fresh 60-second window:

| Test | Result |
| --- | --- |
| 12 ordinary failed sign-ins | Blocked from the 11th (HTTP 429, `Retry-After: 60`) |
| 12 attempts, each with a different fake `X-Forwarded-For` | Blocked from the 11th |
| 12 attempts with a fake two-address `X-Forwarded-For` | Blocked from the 11th |
| 12 attempts, each with a different fake `True-Client-IP` | Blocked from the 11th |
| A second network (a phone on mobile data) while the first computer was blocked | Not blocked: it got the normal "incorrect email or password" message |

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
| `backend/.env`        | `CLIENT_IP_HEADER`    | Header that holds the real client IP behind a hosting edge that overwrites it (`true-client-ip` on Render). Empty locally. See [Rate limiting behind Render](#rate-limiting-behind-render) |
| `backend/.env`        | `SWAGGER_ENABLED`     | Serve `/api/docs`; defaults to `true`, or `false` when `NODE_ENV=production` |
| `backend/.env`        | `SEED_ADMIN_PASSWORD`, `SEED_REP1_PASSWORD`, `SEED_REP2_PASSWORD` | Demo account passwords for `db:seed` (8 characters to 72 bytes) |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL` | API base URL including `/api`; inlined at build time |
| `frontend/.env.local` | `NEXT_PUBLIC_CURRENCY`, `NEXT_PUBLIC_LOCALE` | Display currency and locale (default `INR`, `en-IN`) |

Only for scripts, never set on a server: `SEED_ALLOW_REMOTE=true` lets the seed write to a non-local database, and `CLEANUP_ALLOW_REMOTE=true` lets the browser-test cleanup delete tagged test rows there.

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
| `npm run db:seed`              | Create the demo users (local databases unless `SEED_ALLOW_REMOTE=true`) |
| `npm run test:browser:cleanup` | Delete data tagged by the browser tests (local databases unless `CLEANUP_ALLOW_REMOTE=true`) |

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
- **Rate limiting:** limits are per IP and kept in memory, so a restart resets them. There is no per-account lockout. On Render, the client IP comes from the `True-Client-IP` header, which Render doesn't officially document (see [Rate limiting behind Render](#rate-limiting-behind-render)).
- **Email existence is visible:** `POST /auth/register` returns `409` for an existing email. Creating a lead with an existing email also returns `409`, even when the lead belongs to another rep.
- **Deal stages:** stages can move in any direction, including from WON back to PROSPECTING. Every change is recorded in the stage history.
- **Notification metadata:** includes the IDs, never the names, of the previous assignee or owner and of the user who made the change.
- **Dependency audit:** `npm audit` reports 0 findings for runtime dependencies in both apps. 19 moderate or low findings remain in backend development tools (Jest's `glob`/`minimatch` chain and the Nest CLI), with no non-breaking fix available.

**Deployment**
- **Free plans:** the API sleeps when idle and takes about a minute to wake, and the plans have monthly usage limits (see [Free-tier behavior](#free-tier-behavior)). There is no uptime guarantee, monitoring or alerting.
- **Secrets:** production secrets live in Render's environment settings, not in a dedicated secret manager. Locally, PostgreSQL runs in Docker on `127.0.0.1` only.
- **PostgreSQL versions:** CI and local development use PostgreSQL 17, while Neon runs 18. The migrations and the full browser journey pass on 18.
- **One API instance:** Socket.IO rooms and rate-limit counters live in process memory. Several instances would need a shared adapter, such as Redis, which this project intentionally doesn't use.
- **Socket after deletion:** a deleted user's open socket stays connected until their token expires (at most one hour). REST requests are refused immediately.
- **Frontend configuration:** `NEXT_PUBLIC_API_URL` is fixed at build time, so each environment needs its own frontend build.
- **Production setup:** the demo seed and the browser-test cleanup refuse to run with `NODE_ENV=production`, and refuse a non-local database unless `SEED_ALLOW_REMOTE=true` or `CLEANUP_ALLOW_REMOTE=true` is set. A real production system would need another way to create users, since there is no admin registration.
- **Branch protection:** `main` and `develop` are protected. Changes need a pull request, and the backend, frontend and browser CI checks must pass before merging. These rules apply to administrators too. No reviewer approval is required, because this is a solo project.
