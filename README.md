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
