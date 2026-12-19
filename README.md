# SalesFlow CRM

A web CRM for a small sales team. It covers leads, deals and their pipeline stages, follow-up tasks, a dashboard, and persistent notifications delivered in real time. Admins manage the whole organization; sales reps work only with their own records.

**Status:** all features for the assignment are complete and tested. The app runs locally and is not deployed (see [Known limitations](#known-limitations)).

**More documentation:** [Architecture diagrams](docs/ARCHITECTURE.md) · [Testing and results](docs/TESTING.md) · [Demo script](docs/DEMO.md) · [AI assistance disclosure](#ai-assistance-disclosure)

## Features

- **Authentication**
  - Register and log in; one-hour JWT access tokens.
  - Passwords hashed with bcrypt; login and registration rate-limited.
  - The session is restored on refresh and ends automatically when the token expires.
- **Roles and record-level access**
  - `ADMIN` sees and manages everything.
  - `SALES_REP` sees only the leads assigned to them, the deals they own, and their tasks on those records.
  - Only admins assign, reassign or delete.
- **Leads**
  - Create, view, edit and delete, with search, status and assignee filters, sorting and pagination.
  - Emails are normalized and unique.
  - Status follows a fixed lifecycle.
  - A qualified lead converts into a deal at most once, even when two requests arrive at the same time.
- **Deals**
  - Create directly or from a qualified lead.
  - Exact decimal values.
  - Filter by stage, owner, value range and closing dates.
  - A table view and a pipeline board.
  - Every stage change is recorded in a stage history, in the same transaction as the change.
- **Tasks**
  - Linked to exactly one lead or deal, with priority, status and due date.
  - Upcoming and overdue views; completed tasks are never overdue.
  - Open tasks follow their record when its owner changes.
- **Dashboard**
  - Lead counts by status.
  - Active, won and lost deals; pipeline and won value; deals by stage.
  - Task counts.
  - Scoped to the viewer's records.
- **Notifications**
  - Created for assignments, reassignments and deal stage changes.
  - Stored in the same transaction as the change.
  - Pushed live over Socket.IO to the recipient only.
  - Missed notifications are fetched over REST after reconnecting.
  - Read and unread filters, mark one or all as read.
- **Web app**
  - Responsive layout: collapsible sidebar and a mobile drawer.
  - Notification bell with toasts.
  - Role-aware controls.
  - Loading, empty and error states.
- **API documentation:** Swagger UI at `/api/docs`, off by default in production.

## Technology stack

| Layer    | Technology |
| -------- | ---------- |
| Backend  | NestJS 12 (TypeScript), Prisma 7.10 + `@prisma/adapter-pg`, Passport JWT, bcrypt, `@nestjs/throttler`, Socket.IO 4.8, Swagger |
| Frontend | Next.js 16.5 (App Router), React 19, Tailwind CSS 4, TanStack Query 5, socket.io-client 4.8, Lucide icons, Sonner toasts |
| Database | PostgreSQL 17 (Docker Compose, bound to 127.0.0.1) |
| Testing  | Jest (backend unit and e2e tests against an isolated test database), Playwright (browser tests against the running stack), GitHub Actions CI |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js 16 app<br/>React 19, TanStack Query"]
  end
  subgraph API["NestJS 12 API (port 4000, prefix /api)"]
    REST["REST controllers<br/>JWT + roles guards"]
    GW["Socket.IO gateway<br/>/notifications"]
  end
  DB[("PostgreSQL 17")]
  UI -- "REST, Bearer token" --> REST
  UI <-->|"WebSocket, token in handshake"| GW
  REST -- "Prisma transactions" --> DB
  REST -- "committed notifications" --> GW
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the full system diagram, the database ERD, the authentication flow and the real-time notification flow.

## Repository layout

```
salesflow-crm/
├── backend/             NestJS API (port 4000, prefix /api) + Prisma schema, migrations, seed
├── frontend/            Next.js app (port 3000) + Playwright browser tests (frontend/e2e)
├── docs/                Architecture, testing, demo script, screenshots
├── .github/workflows/   CI: backend, frontend and browser jobs
├── docker-compose.yml   Local PostgreSQL
├── .env.example         Docker Compose credentials (local only)
└── README.md
```

## Prerequisites

- Node.js 22.12 or later (developed and tested on Node 26.13 with npm 11; CI uses Node 26)
- Docker Desktop (for PostgreSQL)
- Git

## Installation and running (Windows PowerShell)

```powershell
# 1. Environment files (local development values only)
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
#    Then edit backend\.env: set JWT_SECRET (the API refuses the placeholder),
#    and choose your own SEED_*_PASSWORD values. To generate a secret:
#    node -e "console.log(require('crypto').randomBytes(64).toString('base64url'))"

# 2. Database
docker compose up -d
docker compose ps            # wait for "healthy"

# 3. Backend (http://localhost:4000/api)
cd backend
npm ci                       # exact versions from package-lock.json
npm run prisma:deploy        # apply migrations
npm run db:seed              # demo users (idempotent)
npm run start:dev

# 4. Frontend (http://localhost:3000), in a second terminal
cd frontend
npm ci
npm run dev
```

> **Port 5432 already in use?** Set `POSTGRES_PORT` in `.env` to another port (e.g. `5434`) and update `DATABASE_URL` in `backend/.env` to match.

**Production builds:**
- **Backend:** `npm run build` then `npm run start:prod`.
- **Frontend:** `npm run build` then `npm start`.
- `NEXT_PUBLIC_*` values are inlined at build time, so rebuild the frontend after changing them.

## Demo accounts

`npm run db:seed` creates three accounts:

| Email | Role | Password |
| ----- | ---- | -------- |
| `admin@salesflow.demo` | ADMIN | value of `SEED_ADMIN_PASSWORD` in `backend/.env` |
| `rep1@salesflow.demo` | SALES_REP | value of `SEED_REP1_PASSWORD` |
| `rep2@salesflow.demo` | SALES_REP | value of `SEED_REP2_PASSWORD` |

- **Running it again:** the seed is idempotent. It never changes the password or role of an existing account.
- **Where it refuses to run:** when `NODE_ENV=production`, or when `DATABASE_URL` points to a host other than localhost (unless `SEED_ALLOW_REMOTE=true` is set for a disposable environment).
- **Example passwords:** the values in `backend/.env.example` are clearly marked local-only examples. Choose your own.
- **New accounts:** the registration page always creates a `SALES_REP`. There is no way to register as an admin.

## Useful URLs

| URL                                  | Description            |
| ------------------------------------ | ---------------------- |
| http://localhost:3000                | Web application        |
| http://localhost:4000/api/health     | API health check (`/health/ready` also checks the database) |
| http://localhost:4000/api/docs       | Swagger UI (off by default when `NODE_ENV=production`; set `SWAGGER_ENABLED=true` to serve it) |
| http://localhost:4000/api/docs-json  | OpenAPI JSON           |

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

## Screenshots

These were captured by the browser tests (`docs/screenshots`), so the names in them are test data.

| Dashboard (admin) | Leads (admin) | Deal details and stage history |
| --- | --- | --- |
| ![Admin dashboard](docs/screenshots/02-dashboard-admin.png) | ![Leads list](docs/screenshots/03-leads-admin.png) | ![Deal details](docs/screenshots/05-deal-detail-stage-history.png) |
| **Pipeline board** | **Tasks (sales rep)** | **Notification panel** |
| ![Pipeline board](docs/screenshots/06-deals-pipeline.png) | ![Tasks](docs/screenshots/07-tasks.png) | ![Notification panel](docs/screenshots/08-notification-panel.png) |

Also in the folder: the login page, lead details, the notifications page, the sales-rep dashboard, and three phone layouts (`11`–`13`).

## API reference

Every endpoint is under `/api` and needs `Authorization: Bearer <accessToken>`, except those marked public. Request and response schemas, query parameters and status codes are documented in Swagger (`/api/docs`). List endpoints return `{ data, meta: { page, limit, total, totalPages } }`, with `limit` capped at 100.

| Method and path | Who | Notes |
| --------------- | --- | ----- |
| `GET /health`, `GET /health/ready` | public | Liveness; readiness also queries the database |
| `POST /auth/register` | public, rate-limited | Name, email, password. Always creates a `SALES_REP` |
| `POST /auth/login` | public, rate-limited | Returns `{ accessToken, tokenType, expiresIn, user }` |
| `GET /auth/me` | any | Current user's profile |
| `GET /users/sales-reps` | ADMIN | All `SALES_REP` users, for assignment pickers |
| `GET /leads`, `POST /leads` | any (scoped) | Filters: `search`, `status`, `assignedUserId`, `unassigned`, `sortBy`/`sortOrder`, `page`/`limit` |
| `GET /leads/{id}`, `PATCH /leads/{id}` | any (scoped) | Only an ADMIN can change `assignedUserId` |
| `DELETE /leads/{id}` | ADMIN | `409` if the lead has a deal or tasks |
| `POST /leads/{id}/convert` | any (scoped) | QUALIFIED leads only, at most once (`409` otherwise) |
| `GET /deals`, `POST /deals` | any (scoped) | Filters: `search`, `stage`, `ownerId`, `minValue`/`maxValue`, `closingFrom`/`closingTo`, sorting, paging |
| `GET /deals/{id}`, `PATCH /deals/{id}` | any (scoped) | A stage change writes a history row; only an ADMIN changes `ownerId` |
| `GET /deals/{id}/stage-history` | any (scoped) | Oldest first, with who changed the stage and when |
| `DELETE /deals/{id}` | ADMIN | `409` if the deal has stage history or tasks |
| `GET /tasks`, `POST /tasks` | any (scoped) | Filters: `search`, `status`, `priority`, `assigneeId`, `leadId`, `dealId`, `due=overdue\|upcoming`, sorting, paging |
| `GET /tasks/{id}`, `PATCH /tasks/{id}` | any (scoped) | A sales rep can't assign a task to someone else |
| `DELETE /tasks/{id}` | ADMIN | |
| `GET /dashboard/summary` | any (scoped) | See below |
| `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all` | any (own only) | See below |
| Socket.IO namespace `/notifications` | any | See below |

Errors use Nest's format, `{ statusCode, message, error }`, where `message` can be a list of validation messages. Codes:
- `400`: invalid input or unknown fields.
- `401`: no valid token.
- `403`: a role or filter that isn't allowed.
- `404`: the record doesn't exist or is outside your scope.
- `409`: a conflict (duplicate email, already converted, deletion blocked).
- `429`: the rate limit was exceeded.

### `GET /api/dashboard/summary`

Scoped like the CRM lists (ADMIN: whole organization; SALES_REP: their own leads, deals and visible tasks). Every status and stage is always present; money is an exact decimal string.

```json
{
  "scope": "OWN_RECORDS",
  "generatedAt": "2026-12-19T05:00:00.000Z",
  "leads": { "total": 3, "byStatus": { "NEW": 2, "CONTACTED": 0, "QUALIFIED": 1, "CONVERTED": 0, "LOST": 0 } },
  "deals": {
    "total": 3, "active": 2, "won": 1, "lost": 0,
    "activePipelineValue": "300.30", "wonValue": "1000.00",
    "byStage": { "PROSPECTING": { "count": 1, "value": "100.10" }, "PROPOSAL": { "count": 1, "value": "200.20" },
                 "NEGOTIATION": { "count": 0, "value": "0.00" }, "WON": { "count": 1, "value": "1000.00" },
                 "LOST": { "count": 0, "value": "0.00" } }
  },
  "tasks": { "total": 4, "pending": 2, "inProgress": 1, "completed": 1, "overdue": 1, "upcoming": 1, "upcomingWindowDays": 7 }
}
```

Definitions:
- **Active deals** are in `PROSPECTING`, `PROPOSAL` or `NEGOTIATION`.
- **Active pipeline value** is the sum of their values.
- **Overdue tasks** are not `COMPLETED` and due before now.
- **Upcoming tasks** are not `COMPLETED` and due within the next 7 days.

### Notifications (REST)

| Method and path | Result |
| --------------- | ------ |
| `GET /api/notifications?page=1&limit=20&isRead=false` | `{ data: Notification[], meta: { page, limit, total, totalPages } }`, newest first; `isRead` optional |
| `GET /api/notifications/unread-count` | `{ "unread": 3 }` |
| `PATCH /api/notifications/{id}/read` | the updated `Notification` (idempotent; `404` if it is not yours) |
| `PATCH /api/notifications/read-all` | `{ "updated": 3 }` |

```json
{
  "id": "uuid", "userId": "uuid",
  "type": "LEAD_ASSIGNED | DEAL_ASSIGNED | DEAL_STAGE_CHANGED | TASK_ASSIGNED",
  "title": "New lead assigned to you",
  "message": "Lead \"Rahul Mehta\" was assigned to you.",
  "metadata": { "leadId": "uuid", "actorId": "uuid", "previousAssigneeId": null },
  "isRead": false, "readAt": null, "createdAt": "2026-12-19T05:00:00.000Z"
}
```

`metadata` contains the affected `leadId`, `dealId` or `taskId`, plus `actorId`. Stage changes also carry `previousStage` and `newStage`; reassignments carry `previousAssigneeId` or `previousOwnerId`.

When notifications are created:

| Event | Recipient |
| ----- | --------- |
| Lead, deal or task assigned or reassigned | the new assignee or owner |
| Open tasks moved by a lead or deal reassignment | the new owner |
| Deal stage changed | the deal owner |

- Nobody is notified about their own action.
- Unchanged values create nothing.
- Notifications are written in the same database transaction as the change.

### Real-time delivery (Socket.IO)

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:4000/notifications', { auth: { token: accessToken } });
socket.on('notification', (n) => { /* same shape as the REST Notification */ });
socket.on('session_expired', () => { /* get a fresh token, reconnect, then GET /api/notifications */ });
socket.on('connect_error', (err) => { /* err.message === 'Unauthorized' for a bad or expired token */ });
```

- **Authentication:** the namespace is `/notifications`. Send the access token in `auth.token`, or as an `Authorization: Bearer` header. A missing, invalid or expired token, or a deleted user, is rejected with `connect_error` "Unauthorized".
- **Delivery:** the server joins each socket to a private room derived from the token, so a notification reaches every open connection of its recipient and nobody else. Events are emitted only after the database transaction commits.
- **Token expiry:** when the token used to connect expires, the server emits `session_expired` and disconnects.
- **Missed notifications:** offline users lose nothing. After (re)connecting, load anything missed with `GET /api/notifications?isRead=false`, because the socket does not replay history.
- **Origins:** browser connections are accepted only from `FRONTEND_ORIGIN`.

## Business rules

**Access (record-level authorization).** An ADMIN sees and manages everything. A SALES_REP sees:

| Record | Visible to a SALES_REP when… |
| ------ | ---------------------------- |
| Lead   | it is assigned to them |
| Deal   | they own it |
| Task   | it is assigned to them **and** they still own its linked lead or deal |

Records outside this scope return `404`; asking a list for another user's records returns `403`. Only an ADMIN can assign or reassign records to other users, and only an ADMIN can delete.

**Linked records.** A response never reveals a lead or deal the caller cannot access: a deal's source lead (`leadId`, `lead`) and a lead's `convertedDealId` are `null` for a SALES_REP who does not own that record.

**Task assignment.**
- A task is linked to exactly one lead or deal.
- The assignee must be the acting ADMIN or the record's current owner (the lead's assigned rep, or the deal's owner). An admin choosing anyone else gets `400`; a sales rep naming another user gets `403`.
- When a lead or deal changes owner, its open tasks (`PENDING`, `IN_PROGRESS`) held by a SALES_REP move to the new owner in the same transaction, and each new assignee is notified. Tasks held by an ADMIN stay where they are.
- Completed tasks keep their original assignee as history. They stay visible to ADMIN, and are hidden from that rep once the rep no longer owns the record.
- Unassigning a lead (ADMIN only) moves its open rep-held tasks to that ADMIN, so no open task is ever left with a rep who can no longer see the record.

**Lead lifecycle.** `NEW → CONTACTED/QUALIFIED/LOST`, `CONTACTED → QUALIFIED/LOST`, `QUALIFIED → CONTACTED/LOST`, `LOST → NEW/CONTACTED`. `CONVERTED` is set only by `POST /api/leads/{id}/convert` (QUALIFIED leads, at most once) and is final for manual changes.

**Deletion.** Nothing that carries history is deleted:
- A lead with a deal or tasks cannot be deleted (`409`).
- A deal with stage history or tasks cannot be deleted (`409`).
- Deleting a converted deal that has neither (an undone conversion) returns its lead to `QUALIFIED` in the same transaction, so the lead can be converted again.

## Frontend

### Structure

```
frontend/src/
├── app/                   Routes. (auth): /login, /register. (app): protected pages
│   └── (app)/layout.tsx   AuthGate → real-time notifications → app shell
├── components/ui/         Reusable UI: button, fields, dialog, data table, pagination, badges, states
├── components/layout/     App shell (collapsible sidebar, mobile drawer, top bar), auth gate, bell
├── features/              One folder per area: auth, dashboard, leads, deals, tasks, notifications
└── lib/                   Typed API client, session store, auth hooks, query keys, formatting
```

- **API access:** `lib/api.ts` has one typed function per endpoint; `lib/types.ts` mirrors the backend DTOs. `lib/api-client.ts` turns every failure into an `ApiError` with the server's messages, which forms and pages display (duplicate emails, forbidden changes, deletion conflicts, rate limits).
- **Server state:** TanStack Query. Any CRM change refreshes leads, deals, tasks and the dashboard together, so screens never show stale data.
- **Roles in the UI:** admin-only controls (assignment, owner changes, deletion, assignee filters) are hidden from sales reps. The API enforces every rule itself; the UI only avoids offering actions that would be refused.
- **Accessibility:** native `<dialog>` modals (focus trap, Escape), labelled form controls with linked error messages, keyboard-usable menus, and badges that never rely on colour alone. Tables become stacked cards on phones, so no page scrolls sideways.

### Authentication and session handling

The API issues a one-hour bearer token and has no refresh tokens or cookies. The frontend:

- keeps the token in **sessionStorage** (`lib/session.ts`). It survives a refresh, so the session is restored and re-checked with `GET /auth/me`, but it is scoped to one tab and removed when the tab closes;
- never puts the token in a URL, the page or a log. Socket.IO receives it in the handshake `auth` payload;
- ends the session on sign-out, on any 401 response, on the server's `session_expired` event, and by a timer at the token's expiry, then redirects to `/login` with a message;
- clears all cached data on sign-in and sign-out, so nothing from one user survives into another user's session.

Trade-off: scripts running on the page could read sessionStorage. The app loads no third-party scripts and relies on React's escaping. An httpOnly cookie would need backend changes (cookie auth plus CSRF protection).

### Real-time notifications

`features/notifications/realtime.tsx` opens one Socket.IO connection per signed-in tab and closes it on sign-out or unmount. A new `notification` event:

1. shows a toast with a link to the record;
2. updates the bell's unread count and the notification lists;
3. refreshes the CRM data.

Events already shown are ignored. On every connect and reconnect the client refetches notifications over REST, which is how anything missed while offline appears. The top bar shows the connection state (Live / Reconnecting).

### Money, dates and time zones

- **Money:** amounts stay exact decimal strings end to end. Inputs are validated against the API's rule (up to 12 digits and 2 decimals) and sent as strings. Display uses `Intl.NumberFormat` on the string, so values are never rounded through a float. One organisation-wide currency is configured with `NEXT_PUBLIC_CURRENCY` (default Indian rupee).
- **Deal closing dates:** calendar dates without a time zone, shown exactly as stored.
- **Task due dates:** entered and shown in the user's local time, and sent to the API as UTC ISO timestamps. The API computes `isOverdue`, and completed tasks are never overdue.

### Browser tests

`frontend/e2e/crm-journey.spec.ts` runs 16 Playwright tests in Microsoft Edge against the real running frontend, API and database, using separate browser contexts for the admin and two sales reps.

- **What it covers:** sign-in errors, registration, real-time assignment and stage-change notifications without reloading, lead qualification and conversion, stage history, linked tasks with upcoming and overdue views, dashboard updates, access denial for another rep (in the UI and the API), deletion conflicts, notification persistence and reconnect sync, sign-out, mobile layout, and console errors.
- **Running it:** start the application, then:

  ```powershell
  cd frontend
  npm run test:browser
  ```

- **Credentials:** demo passwords come from `E2E_ADMIN_PASSWORD` / `E2E_REP1_PASSWORD` / `E2E_REP2_PASSWORD`, or else from the `SEED_*` values in `backend/.env`. They are never printed.
- **Test data:** everything the tests create is tagged (`@e2e-browser.test` emails, `[e2e-browser]` names). `npm run test:browser:cleanup` deletes only those rows, before and after each run (set `E2E_KEEP_DATA=true` to keep them).
- **Another stack or browser:** `E2E_BASE_URL` and `E2E_API_URL` point the tests at other ports (default `http://localhost:3000` and `http://localhost:4000/api`). `E2E_BROWSER_CHANNEL=""` uses Playwright's bundled Chromium (`npx playwright install chromium`) instead of Edge.
- **In CI:** the `browser` job in `.github/workflows/ci.yml` runs the same suite in headless Chromium against production builds of the API and web app. It uses a throwaway PostgreSQL service and a JWT secret and demo passwords generated for each run. When a test fails, it uploads the Playwright traces and screenshots as an artifact and prints the last 100 lines of the server logs in the job log.

Screenshots from the latest run are in [`docs/screenshots`](docs/screenshots).

## Testing

| Suite | Command | Latest result |
| ----- | ------- | ------------- |
| Backend unit tests (20 suites) | `cd backend; npm test` | 104 / 104 passed |
| Backend e2e tests (9 suites, isolated `*_test` database) | `cd backend; npm run test:e2e` | 105 / 105 passed |
| Browser tests (Playwright, 16 journeys, running stack) | `cd frontend; npm run test:browser` | 16 / 16 passed |
| Lint, type-check, production builds | see [Scripts](#scripts) | pass |

GitHub Actions runs three jobs on every pull request into, and every push to, `develop` or `main`:
- **backend:** lint, types, unit tests, e2e tests and build;
- **frontend:** lint, types and build;
- **browser:** the full Playwright suite against production builds and a throwaway database.

[docs/TESTING.md](docs/TESTING.md) has the per-suite results, what each suite covers, how test data is isolated, and how to reproduce every run.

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
- **Branch protection:** the GitHub repository is private on the Free plan, so branch protection can't be enforced. Merges are expected to wait for green CI.

## AI assistance disclosure

This project was built with substantial help from an AI coding assistant, **Claude Code** (Anthropic), working in the author's repository and terminal.

- **The author** defined the requirements and the phase-by-phase scope, set the constraints (security, testing and Git workflow), reviewed each phase's report, and approved every merge.
- **The assistant** wrote most of the code, tests, CI configuration and documentation, ran the commands, and investigated and fixed failures. It also ran the security and code reviews.
- **Results:** every test count and CI result in this repository comes from runs that were actually executed and observed, not estimated.
- **Responsibility:** the author is responsible for reviewing and understanding the submitted code.
- **`AGENTS.md` files:** `backend/AGENTS.md` and `frontend/AGENTS.md` came from the framework scaffolding. They hold version notes for AI coding assistants and don't affect the application.
