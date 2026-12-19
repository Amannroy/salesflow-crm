# SalesFlow CRM API

This page describes the REST API and the real-time notification channel. Interactive documentation, with every request and response schema, is served by Swagger at http://localhost:4000/api/docs while the API runs locally.

**Words used below**
- **any:** any signed-in user.
- **scoped:** a sales rep only sees and changes their own records (see [Business rules](#business-rules)). An admin sees everything.
- **own only:** each user only ever sees their own notifications.

## Endpoints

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
| `GET /dashboard/summary` | any (scoped) | See [Dashboard summary](#dashboard-summary-get-apidashboardsummary) |
| `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all` | any (own only) | See below |
| Socket.IO namespace `/notifications` | any | See below |

## Errors

Errors use Nest's format, `{ statusCode, message, error }`, where `message` can be a list of validation messages. Codes:
- `400`: invalid input or unknown fields.
- `401`: no valid token.
- `403`: a role or filter that isn't allowed.
- `404`: the record doesn't exist or is outside your scope.
- `409`: a conflict (duplicate email, already converted, deletion blocked).
- `429`: the rate limit was exceeded.

## Dashboard summary: `GET /api/dashboard/summary`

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

## Notifications (REST)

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

## Real-time delivery (Socket.IO)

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
