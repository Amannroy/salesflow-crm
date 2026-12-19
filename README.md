# SalesFlow CRM

A CRM for managing leads, deals and the sales pipeline.

**Status:** Phase 1 (foundation): project scaffolding, API health check, Swagger, local PostgreSQL and a temporary landing page. The database schema, authentication and business features come in later phases.

## Stack

| Layer    | Technology                                                          |
| -------- | ------------------------------------------------------------------- |
| Backend  | NestJS 12 (TypeScript, CommonJS), @nestjs/config, @nestjs/swagger, class-validator, Jest |
| Frontend | Next.js 16 (App Router, `src/` dir), React 19, Tailwind CSS 4, ESLint |
| Database | PostgreSQL 17 (Docker Compose). Prisma ORM is added in Phase 2      |
| Planned  | JWT auth, Socket.IO                                                 |

## Repository layout

```
salesflow-crm/
├── backend/             NestJS API (port 4000, prefix /api)
├── frontend/            Next.js app (port 3000)
├── docker-compose.yml   Local PostgreSQL
├── .env.example         Docker Compose credentials (local only)
└── README.md
```

## Prerequisites

- Node.js 22.12+ (developed on Node 26.13, npm 11.20)
- Docker Desktop (for PostgreSQL)

## Getting started (Windows PowerShell)

```powershell
# 1. Environment files (local development values only)
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local

# 2. Database
docker compose up -d
docker compose ps            # wait for "healthy"

# 3. Backend (http://localhost:4000/api)
cd backend
npm install
npm run start:dev

# 4. Frontend (http://localhost:3000), in a second terminal
cd frontend
npm install
npm run dev
```

> **Port 5432 already in use?** Set `POSTGRES_PORT` in `.env` to another port (e.g. `5434`) and update `DATABASE_URL` in `backend/.env` to match.

## Useful URLs

| URL                                  | Description            |
| ------------------------------------ | ---------------------- |
| http://localhost:3000                | Frontend               |
| http://localhost:4000/api/health     | API health check       |
| http://localhost:4000/api/docs       | Swagger UI             |
| http://localhost:4000/api/docs-json  | OpenAPI JSON           |

## Scripts

**Backend** (`backend/`)

| Command              | Purpose                          |
| -------------------- | -------------------------------- |
| `npm run start:dev`  | Start in watch mode              |
| `npm run build`      | Compile to `dist/`               |
| `npm run start:prod` | Run the compiled build           |
| `npm run lint`       | ESLint                           |
| `npm test`           | Unit tests (Jest)                |
| `npm run test:e2e`   | End-to-end tests (Jest + Supertest) |

**Frontend** (`frontend/`)

| Command         | Purpose                     |
| --------------- | --------------------------- |
| `npm run dev`   | Start the dev server        |
| `npm run build` | Production build            |
| `npm start`     | Serve the production build  |
| `npm run lint`  | ESLint                      |

## Environment variables

| File                  | Variable              | Description                                      |
| --------------------- | --------------------- | ------------------------------------------------ |
| `.env`                | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | Docker Compose database settings |
| `backend/.env`        | `PORT`                | API port (default 4000)                          |
| `backend/.env`        | `FRONTEND_ORIGIN`     | Allowed CORS origin(s), comma-separated          |
| `backend/.env`        | `DATABASE_URL`        | PostgreSQL connection string (Phase 2)           |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL` | API base URL including `/api`; inlined at build time |

Real `.env` files are git-ignored; only `*.env.example` files are committed.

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
- When a lead or deal is reassigned, its open tasks (`PENDING`, `IN_PROGRESS`) held by the previous owner move to the new owner in the same transaction.
- Completed tasks keep their original assignee as history. They stay visible to ADMIN, and are hidden from that rep once the rep no longer owns the record.
- Unassigning a lead moves no tasks; its tasks are then visible only to ADMIN until the lead is assigned again.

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
