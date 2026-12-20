# SalesFlow CRM

SalesFlow CRM is a web app that helps a small sales team keep track of its work, from the first contact with a customer to a closed deal.

- **Leads:** people or companies who might buy. The team records them, assigns each one to a sales rep, and follows its progress.
- **Deals:** possible sales. A promising lead becomes a deal, which moves through pipeline stages until it is won or lost.
- **Tasks:** follow-ups such as calls or meetings, each linked to a lead or a deal.
- **Dashboard:** a summary of everything above.
- **Notifications:** shown instantly when work is assigned to you or one of your deals changes stage.

There are two kinds of users. **Admins** see and manage everything. **Sales reps** only see the records assigned to them.

**Status:** complete, tested and deployed. Try the [live demo](#live-demo), or run it on your own computer with the [setup steps](#getting-started).

## Live demo

| What | Link |
| --- | --- |
| Web app | https://salesflow-crm-two.vercel.app |
| API docs (Swagger) | https://salesflow-crm-api-vxpy.onrender.com/api/docs |
| API health check | https://salesflow-crm-api-vxpy.onrender.com/api/health |

- **The first visit can be slow.** Everything runs on free plans. The API sleeps after 15 minutes without visitors, and waking it takes about a minute. If sign-in fails with a connection error, wait a minute and try again, or open the API health check link first and wait for it to load. The database also pauses when idle, but wakes within a second or two.
- **Demo accounts:** the passwords for the admin and the two sales rep accounts are shared privately with evaluators. They are never published here. You can also register your own account, which becomes a sales rep that sees only its own records.
- **Demo data:** all names, companies, emails and phone numbers are made up. The data can be restored to a clean copy at any time; see [Configuration and deployment](docs/DEPLOYMENT.md#protecting-the-demo-data).

## Features

- **Sign-in:** register and sign in. Passwords are stored securely, and repeated sign-in attempts are rate-limited.
- **Access by role:** admins assign work and can delete records. Sales reps work only with their own leads, deals and tasks. The server enforces this on every request, not just the screen. See the [permission rules](docs/API.md#business-rules).
- **Leads:** create, search, filter, sort and assign leads, and move them through statuses (new, contacted, qualified, converted, lost). No two leads can share an email address.
- **Deals:** create a deal directly, or convert a qualified lead into one (only once per lead). Use a table or a pipeline board. Every stage change is saved in the deal's history.
- **Tasks:** due dates, priorities and statuses, with "upcoming" and "overdue" views. Completed tasks are never shown as overdue.
- **Dashboard:** lead counts by status, active and won deals, pipeline value, and task counts. Admins see the whole team's totals; sales reps see their own.
- **Notifications:** saved in the database and pushed to the right person instantly. Anything missed while offline appears after reconnecting.
- **Works on phones:** responsive layout with clear loading, empty and error states.
- **API documentation:** interactive Swagger docs.

## Screenshots

| Dashboard | Pipeline board | Deal with stage history |
| --- | --- | --- |
| ![Admin dashboard](docs/screenshots/02-dashboard-admin.png) | ![Pipeline board](docs/screenshots/06-deals-pipeline.png) | ![Deal details and stage history](docs/screenshots/05-deal-detail-stage-history.png) |
| **Leads** | **Tasks** | **Notifications** |
| ![Leads list](docs/screenshots/03-leads-admin.png) | ![Tasks list](docs/screenshots/07-tasks.png) | ![Notification panel](docs/screenshots/08-notification-panel.png) |

The browser tests took these screenshots, so the names in them are test data. [More screenshots](docs/screenshots), including phone layouts.

## Tech stack

| Part | Technology |
| --- | --- |
| Backend (API) | NestJS 12 with TypeScript, Prisma 7 ORM, JWT authentication, Socket.IO, Swagger |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query |
| Database | PostgreSQL: version 17 in Docker locally, Neon (PostgreSQL 18) in the cloud |
| Hosting | Vercel (web app), Render (API), Neon (database), all on free plans |
| Testing | Jest (unit and API tests), Playwright (browser tests), GitHub Actions (CI) |

## How it works

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js web app<br/>(hosted on Vercel)"]
  end
  subgraph API["NestJS API (hosted on Render)"]
    REST["REST endpoints<br/>sign-in and role checks"]
    GW["Socket.IO<br/>live notifications"]
  end
  DB[("PostgreSQL<br/>(Neon)")]
  UI -- "requests with a sign-in token" --> REST
  GW -- "new notifications" --> UI
  REST -- "reads and writes" --> DB
  REST -- "after each saved change" --> GW
```

The web app sends every request to the API over HTTPS with the user's sign-in token. The API checks who the user is and what they may see, then saves the change and any notifications in one database transaction. Once the change is saved, it pushes the notification to the recipient over Socket.IO.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the detailed diagrams: the database design, the sign-in flow and the notification flow.

## Getting started

### What you need

- [Node.js](https://nodejs.org) 22.12 or later. It was developed and tested on Node 26.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), for the database. Make sure it is running.
- Git.

### Setup

The commands are for Windows PowerShell. On macOS or Linux, use `cp` instead of `Copy-Item` and `/` instead of `\`.

**1. Get the code and create your settings files.**

```powershell
git clone https://github.com/Amannroy/salesflow-crm.git
cd salesflow-crm
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

**2. Set a sign-in secret.** Generate a random value:

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('base64url'))"
```

Paste it as `JWT_SECRET` in `backend\.env`. The API won't start with the placeholder. While you have the file open, you can also choose your own demo passwords (`SEED_ADMIN_PASSWORD`, `SEED_REP1_PASSWORD`, `SEED_REP2_PASSWORD`).

**3. Start the database.**

```powershell
docker compose up -d
docker compose ps        # wait until the status shows "healthy"
```

**4. Start the API.** It runs at http://localhost:4000/api.

```powershell
cd backend
npm ci                   # install dependencies
npm run prisma:deploy    # create the database tables
npm run db:seed          # create the three demo accounts
npm run start:dev
```

**5. Start the web app.** Open a second terminal in the `salesflow-crm` folder:

```powershell
cd frontend
npm ci
npm run dev
```

If port 5432 is already in use, see [Configuration and deployment](docs/DEPLOYMENT.md#production-builds).

### Local links

These work once the app is running.

| What | Link |
| --- | --- |
| Web app | http://localhost:3000 |
| API docs (Swagger) | http://localhost:4000/api/docs |
| API health check | http://localhost:4000/api/health |

## Demo accounts

On the live demo, the passwords are shared privately (see [Live demo](#live-demo)). Locally, `npm run db:seed` creates three accounts:

| Email | Role | Password |
| --- | --- | --- |
| `admin@salesflow.demo` | Admin | the value of `SEED_ADMIN_PASSWORD` in `backend\.env` |
| `rep1@salesflow.demo` | Sales rep | the value of `SEED_REP1_PASSWORD` |
| `rep2@salesflow.demo` | Sales rep | the value of `SEED_REP2_PASSWORD` |

- **Running the seed again** is safe. It never creates duplicates or changes an existing account's password or role.
- **Seeing live notifications:** sign in as the admin in one browser tab and as `rep1` in another. Each tab keeps its own sign-in. Assign a lead to rep 1 and watch rep 1's tab.
- **Guided tour:** [docs/DEMO.md](docs/DEMO.md) is a 7-minute walkthrough.
- **New accounts:** anyone who registers through the app becomes a sales rep.

## Tests

| Tests | Command | Latest result |
| --- | --- | --- |
| Backend unit tests | `cd backend; npm test` | 110 of 110 passed |
| Backend API tests (separate test database) | `cd backend; npm run test:e2e` | 107 of 107 passed |
| Browser tests (needs the running app) | `cd frontend; npm run test:browser` | 16 of 16 passed, both locally and against the live deployment |

GitHub Actions runs all three, plus linting, type checks and production builds, on every pull request into, and every push to, `develop` or `main`. Both branches are protected: changes reach them only through a pull request whose checks have all passed. [docs/TESTING.md](docs/TESTING.md) explains what each test covers and how to reproduce the results.

## Known limitations

- **Free hosting:** the API sleeps after 15 idle minutes, and the first request after that takes about a minute. The free plans also cap monthly usage: 750 server hours on Render, and 100 compute hours and 1 GB of storage on Neon. Vercel's free plan is for non-commercial use.
- **Rate limit relies on the host:** sign-in attempts are counted per visitor using the `True-Client-IP` header that Render's network sets. This was tested, but Render doesn't officially document it.
- **One server only:** live connections and rate-limit counters live in the API's memory, so running several API servers would need extra infrastructure, such as Redis.
- **No refresh tokens:** a session lasts one hour, with no server-side sign-out. The sign-in token is kept in the browser tab's session storage.
- **Email checks reveal accounts:** registering or adding a lead with an email that already exists returns an error, which shows that the email is in use.
- **Free stage movement:** deal stages can move in any direction, even after a deal is won. Every move is recorded.
- **Development-tool warnings:** `npm audit` reports 19 moderate or low issues in backend development tools. The application's runtime dependencies have none.

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) has the full list, plus environment variables, scripts and production builds.

## Documentation

| Document | Contents |
| --- | --- |
| [docs/API.md](docs/API.md) | Every API endpoint, permissions, the dashboard and notification formats, and business rules |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System, database, sign-in and notification diagrams, and the frontend design |
| [docs/TESTING.md](docs/TESTING.md) | Detailed test results and how to run them |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | The live deployment (Vercel, Render, Neon), configuration, scripts and all limitations |
| [docs/DEMO.md](docs/DEMO.md) | A step-by-step demo script |

## AI assistance disclosure

This project was built with substantial help from an AI coding assistant, **Claude Code** (Anthropic), working in the author's repository and terminal.

- **The author** defined the requirements and the phase-by-phase scope, set the constraints (security, testing and Git workflow), reviewed each phase's report, and approved every merge.
- **The assistant** wrote most of the code, tests, CI configuration and documentation, ran the commands, and investigated and fixed failures. It also ran the security and code reviews.
- **Results:** every test count and CI result in this repository comes from runs that were actually executed and observed, not estimated.
- **Responsibility:** the author is responsible for reviewing and understanding the submitted code.
- **`AGENTS.md` files:** `backend/AGENTS.md` and `frontend/AGENTS.md` came from the framework scaffolding. They hold version notes for AI coding assistants and don't affect the application.
