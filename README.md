# SalesFlow CRM

A CRM for managing leads, deals, tasks and the sales pipeline, with role-based access and real-time notifications.

**Status:** feature-complete for the assignment: authentication and roles, leads, deals (with stage history and lead conversion), tasks, dashboard, persistent and real-time notifications, and the full web frontend.

## Stack

| Layer    | Technology |
| -------- | ---------- |
| Backend  | NestJS 12 (TypeScript), Prisma 7 + PostgreSQL, JWT (Passport), Socket.IO 4.8, Swagger, Jest + Supertest |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query 5, socket.io-client 4.8, Lucide icons, Sonner toasts |
| Database | PostgreSQL 17 (Docker Compose) |
| Testing  | Jest unit and e2e tests (backend, isolated test database); Playwright browser tests against the real stack |

## Repository layout

```
salesflow-crm/
├── backend/             NestJS API (port 4000, prefix /api) + Prisma schema and migrations
├── frontend/            Next.js app (port 3000) + Playwright browser tests (frontend/e2e)
├── docs/screenshots/    Screenshots captured by the browser tests
├── docker-compose.yml   Local PostgreSQL
├── .env.example         Docker Compose credentials (local only)
└── README.md
```

## Prerequisites

- Node.js 22.12+ (developed on Node 26.13, npm 11.20)
- Docker Desktop (for PostgreSQL)

## Running the application (Windows PowerShell)

```powershell
# 1. Environment files (local development values only), then fill in the
#    placeholders in backend\.env (JWT_SECRET, SEED_*_PASSWORD)
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local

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

Sign in with a demo account (`admin@salesflow.demo`, `rep1@salesflow.demo`, `rep2@salesflow.demo`) using the password you set in `backend\.env`, or create a new sales rep account on the registration page.

> **Port 5432 already in use?** Set `POSTGRES_PORT` in `.env` to another port (e.g. `5434`) and update `DATABASE_URL` in `backend/.env` to match.

## Useful URLs

| URL                                  | Description            |
| ------------------------------------ | ---------------------- |
| http://localhost:3000                | Web application        |
| http://localhost:4000/api/health     | API health check       |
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
| `npm run test:browser` | Playwright browser tests (needs the running stack, see below) |

## Environment variables

| File                  | Variable              | Description |
| --------------------- | --------------------- | ----------- |
| `.env`                | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | Docker Compose database settings |
| `backend/.env`        | `PORT`                | API port (default 4000) |
| `backend/.env`        | `FRONTEND_ORIGIN`     | Allowed CORS and Socket.IO origin(s), comma-separated |
| `backend/.env`        | `DATABASE_URL`        | PostgreSQL connection string |
| `backend/.env`        | `JWT_SECRET`          | HS256 signing secret (at least 32 characters) |
| `backend/.env`        | `AUTH_RATE_LIMIT`, `AUTH_RATE_TTL_SECONDS` | Login/register rate limit per IP |
| `backend/.env`        | `SWAGGER_ENABLED`     | Serve `/api/docs`; defaults to `true`, or `false` when `NODE_ENV=production` |
| `backend/.env`        | `SEED_ADMIN_PASSWORD`, `SEED_REP1_PASSWORD`, `SEED_REP2_PASSWORD` | Demo account passwords for `db:seed` |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL` | API base URL including `/api`; inlined at build time |
| `frontend/.env.local` | `NEXT_PUBLIC_CURRENCY`, `NEXT_PUBLIC_LOCALE` | Display currency and locale (default `INR`, `en-IN`) |

Real `.env` files are git-ignored; only `*.env.example` files are committed.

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
- **In CI:** the `browser` job in `.github/workflows/ci.yml` runs the same suite in headless Chromium against production builds of the API and web app. It uses a throwaway PostgreSQL service, a JWT secret and demo passwords generated for each run, and uploads traces and server logs only when a test fails.

Screenshots from the latest run are in [`docs/screenshots`](docs/screenshots).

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
- Its assignee is an ADMIN or the current owner of that lead or deal (the lead's assigned rep, or the deal's owner); anything else is rejected with `400`.
- When a lead or deal changes owner, its open tasks (`PENDING`, `IN_PROGRESS`) held by a SALES_REP move to the new owner in the same transaction, and each new assignee is notified. Tasks held by an ADMIN stay where they are.
- Completed tasks keep their original assignee as history. They stay visible to ADMIN, and are hidden from that rep once the rep no longer owns the record.
- Unassigning a lead (ADMIN only) moves its open rep-held tasks to that ADMIN, so no open task is ever left with a rep who can no longer see the record.

**Lead lifecycle.** `NEW → CONTACTED/QUALIFIED/LOST`, `CONTACTED → QUALIFIED/LOST`, `QUALIFIED → CONTACTED/LOST`, `LOST → NEW/CONTACTED`. `CONVERTED` is set only by `POST /api/leads/{id}/convert` (QUALIFIED leads, at most once) and is final for manual changes.

**Deletion.** Nothing that carries history is deleted:
- A lead with a deal or tasks cannot be deleted (`409`).
- A deal with stage history or tasks cannot be deleted (`409`).
- Deleting a converted deal that has neither (an undone conversion) returns its lead to `QUALIFIED` in the same transaction, so the lead can be converted again.

## Dashboard and notifications API

All endpoints require `Authorization: Bearer <accessToken>`. Interactive documentation: `/api/docs`.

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
