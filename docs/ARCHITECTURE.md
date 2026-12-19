# SalesFlow CRM architecture

Four diagrams, each checked against the source files named under it, followed by notes on how the frontend is built.

## 1. System architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js 16 app<br/>React 19, TanStack Query"]
    SS[("sessionStorage<br/>access token")]
    UI --- SS
  end

  subgraph API["NestJS 12 API (port 4000, prefix /api)"]
    direction TB
    Guards["Global guards<br/>JwtAuthGuard then RolesGuard<br/>ThrottlerGuard on login and register"]
    Modules["Modules<br/>Auth, Users, Leads, Deals, Tasks,<br/>Dashboard, Notifications, Health"]
    Notif["NotificationsService<br/>writes notifications in the business transaction"]
    GW["Socket.IO gateway<br/>namespace /notifications"]
    Guards --> Modules --> Notif
    Notif -- "after commit" --> GW
  end

  DB[("PostgreSQL 17<br/>Docker, 127.0.0.1:5432<br/>Prisma 7 + adapter-pg")]

  UI -- "REST, Authorization: Bearer" --> Guards
  UI <-->|"WebSocket, token in handshake"| GW
  Modules -- "Prisma queries and transactions" --> DB
```

- **Frontend:** `frontend/src` has its routes in `app/`, the typed client in `lib/api.ts` and `lib/api-client.ts`, and the socket in `features/notifications/realtime.tsx`.
- **Backend:** each module is one folder in `backend/src`. The guards are registered globally in `auth/auth.module.ts`.
- **Transaction boundary:** `notifications/notifications.service.ts`, `transaction()` and `run()`.
- **CORS:** HTTP and Socket.IO accept the same `FRONTEND_ORIGIN` allow-list (`app.setup.ts`, `notifications/socket-io.adapter.ts`).
- **One process:** a single API process serves REST and WebSockets. No Redis or message broker is used.

## 2. Database ERD

```mermaid
erDiagram
  users |o--o{ leads : "assigned (assigned_user_id, nullable)"
  users ||--o{ deals : "owns (owner_id)"
  users ||--o{ tasks : "assigned (assignee_id)"
  users ||--o{ deal_stage_history : "changed (changed_by_id)"
  users ||--o{ notifications : "receives (user_id)"
  leads |o--o| deals : "converted into (deals.lead_id, unique)"
  leads |o--o{ tasks : "linked (lead_id)"
  deals |o--o{ tasks : "linked (deal_id)"
  deals ||--o{ deal_stage_history : "history (deal_id)"

  users {
    uuid id PK
    varchar name
    varchar email UK "lower-case and trimmed (CHECK)"
    varchar password_hash "bcrypt"
    enum role "ADMIN or SALES_REP"
    timestamptz created_at
    timestamptz updated_at
  }
  leads {
    uuid id PK
    varchar name
    varchar email UK "lower-case and trimmed (CHECK)"
    varchar phone
    varchar company
    varchar source
    enum status "NEW CONTACTED QUALIFIED CONVERTED LOST"
    uuid assigned_user_id FK "nullable, ON DELETE SET NULL"
    timestamptz created_at
    timestamptz updated_at
  }
  deals {
    uuid id PK
    varchar name
    decimal value "DECIMAL(14,2), CHECK value >= 0"
    uuid owner_id FK
    enum stage "PROSPECTING PROPOSAL NEGOTIATION WON LOST"
    date expected_closing_date
    uuid lead_id FK, UK "nullable: at most one deal per lead"
    timestamptz created_at
    timestamptz updated_at
  }
  tasks {
    uuid id PK
    varchar title
    text description "nullable"
    uuid assignee_id FK
    uuid lead_id FK "nullable"
    uuid deal_id FK "nullable; CHECK exactly one of lead_id, deal_id"
    timestamptz due_date
    enum priority "LOW MEDIUM HIGH"
    enum status "PENDING IN_PROGRESS COMPLETED"
    timestamptz created_at
    timestamptz updated_at
  }
  deal_stage_history {
    uuid id PK
    uuid deal_id FK
    enum previous_stage "nullable; CHECK differs from new_stage"
    enum new_stage
    uuid changed_by_id FK
    timestamptz created_at
  }
  notifications {
    uuid id PK
    uuid user_id FK "ON DELETE CASCADE"
    varchar type
    varchar title
    text message
    jsonb metadata "nullable"
    boolean is_read "CHECK is_read = (read_at IS NOT NULL)"
    timestamptz read_at "nullable"
    timestamptz created_at
  }
```

- **Sources:** `backend/prisma/schema.prisma` and `backend/prisma/migrations/20261218181939_init/migration.sql`, which adds the six CHECK constraints Prisma's schema language can't express.
- **Foreign keys:** they are `RESTRICT`, so business history can't be deleted by accident, with two exceptions:
  - `leads.assigned_user_id` is `SET NULL`;
  - `notifications.user_id` is `CASCADE`.
- **Times:** all timestamps are `timestamptz`, stored in UTC.

## 3. Authentication flow

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant W as Next.js app
  participant A as NestJS API
  participant DB as PostgreSQL

  U->>W: email and password (login form)
  W->>A: POST /api/auth/login (rate-limited per IP)
  A->>DB: find user by normalised email
  A->>A: bcrypt compare (cost 12)<br/>dummy hash when the email is unknown
  alt wrong email or password
    A-->>W: 401 "Invalid email or password"
  else valid
    A->>A: sign JWT: HS256, sub = user id,<br/>issuer and audience, expires in 1 hour
    A-->>W: { accessToken, tokenType, expiresIn, user }
    W->>W: store token in sessionStorage<br/>and start the expiry timer
  end

  Note over W,A: every later request
  W->>A: GET /api/... with Authorization: Bearer token
  A->>A: JwtAuthGuard verifies signature, algorithm,<br/>issuer, audience and expiry
  A->>DB: reload user by id (deleted users and role changes apply at once)
  A->>A: RolesGuard checks @Roles, then the service applies record-level scope
  A-->>W: data, or 401 / 403 / 404
  W->>W: a 401 ends the session and redirects to /login
```

- **Backend:** `auth/auth.service.ts`, `auth/password.service.ts`, `auth/strategies/jwt.strategy.ts`, `auth/guards/*` and `auth/auth.module.ts`.
- **Frontend:** `lib/session.ts`, `lib/api-client.ts` and `components/layout/auth-gate.tsx`.
- **Not implemented:** refresh tokens and server-side logout.

## 4. Real-time notification flow

```mermaid
sequenceDiagram
  autonumber
  actor Admin
  participant API as NestJS service
  participant DB as PostgreSQL
  participant GW as Socket.IO gateway
  participant Rep as Rep's browser tab(s)

  Rep->>GW: connect /notifications with auth.token
  GW->>GW: verify JWT and load the user (else connect_error "Unauthorized")
  GW->>Rep: join room user:{id}, decided by the server

  Admin->>API: PATCH /api/leads/{id} with assignedUserId = rep
  API->>DB: BEGIN, lock the lead row (SELECT ... FOR UPDATE)
  API->>DB: update the lead, move open rep-held tasks
  API->>DB: INSERT the notification rows
  API->>DB: COMMIT
  API->>GW: publish the committed notifications
  GW-->>Rep: "notification" event to room user:{id}
  Rep->>Rep: toast, refresh the unread count and CRM data

  Note over Rep,GW: offline or reconnecting
  Rep->>GW: reconnect
  Rep->>API: GET /api/notifications (REST resync of anything missed)
  Note over GW,Rep: when the token expires, the gateway emits "session_expired" and disconnects
```

- **Sources:** `notifications/notifications.service.ts`, `notifications/notifications.gateway.ts`, `notifications/notification-messages.ts` and `common/access.ts` (`lockRow`).
- **Atomic writes:** if the transaction rolls back, no notification exists and nothing is emitted.
- **Delivery failures:** a failure to deliver over the socket is logged, and it can't undo the committed change.

## 5. Frontend design

### Folder structure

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
