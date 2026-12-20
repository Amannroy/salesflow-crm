# Testing

Every number here comes from runs that were actually executed. Nothing is estimated.

## Latest results

Local runs on 2026-12-20 (Windows 11, Node 26.13, PostgreSQL 17 in Docker, Microsoft Edge for the browser tests), on the `deploy/cloud` branch:

| Suite | Suites | Tests | Result |
| ----- | ------ | ----- | ------ |
| Backend unit tests (`npm test`) | 21 | 110 | all passed |
| Backend e2e tests (`npm run test:e2e`) | 9 | 107 | all passed |
| Browser tests (`npm run test:browser`) | 1 | 16 | all passed, on the local dev stack (with the local demo data present) and against the live deployment. Earlier runs: 6 on the dev stack and 1 on a fresh-clone production build, with no failures |
| Backend lint, type-check, Prettier, production build | | | pass |
| Frontend lint, type-check, production build (12 routes) | | | pass |
| Prisma `validate`, `migrate status` | | | valid; database up to date |

GitHub Actions ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)):

| Run | Commit | Backend | Frontend | Browser |
| --- | ------ | ------- | -------- | ------- |
| [50463549827](https://github.com/Amannroy/salesflow-crm/actions/runs/50463549827) (PR #5) | `bcafd0f` | pass (104 unit, 105 e2e) | pass | pass (16/16, headless Chromium) |
| [50463904712](https://github.com/Amannroy/salesflow-crm/actions/runs/50463904712) (push to `develop`) | `7b93ce7` | pass | pass | pass |

The CI runs above are for v1.0.1. Every pull request since runs the same three jobs.

The first CI run of the new browser job (run 50463309767) failed at the build step. The job set `NODE_ENV=development`, which `next build` rejects. The fix was to remove that setting; no tests changed.

## Backend unit tests (Jest, `backend/src/**/*.spec.ts`)

| Suite | Tests | What it checks |
| ----- | ----: | -------------- |
| `auth/access-token.verifier.spec.ts` | 5 | Token verification shared by REST and WebSocket |
| `auth/auth.service.spec.ts` | 5 | Login, token claims, generic 401 |
| `auth/client-ip.spec.ts` | 4 | Rate-limit key: the configured client-IP header, never `X-Forwarded-For`; socket address otherwise |
| `auth/dto/auth-dto.validation.spec.ts` | 11 | Registration and login input, email normalization, 72-byte limit |
| `auth/guards/guards.spec.ts` | 5 | `@Public`, JWT guard, roles guard |
| `auth/password.service.spec.ts` | 6 | bcrypt hashing, comparison against a dummy hash for unknown users |
| `auth/strategies/jwt.strategy.spec.ts` | 3 | User reloaded from the database; deleted users rejected |
| `common/access.spec.ts` | 4 | Assignee rules for reps and admins; row locks limited to known tables |
| `common/validation.spec.ts` | 5 | Date, date-time and money patterns |
| `config/env.validation.spec.ts` | 16 | Required settings, placeholder secrets, rate limits, `CLIENT_IP_HEADER`, `SWAGGER_ENABLED` |
| `deals/dto/deal-dto.validation.spec.ts` | 7 | Money precision and range, dates |
| `events/crm-events.spec.ts` | 2 | Subscribers receive events until they unsubscribe; failing listeners are isolated |
| `health/health.controller.spec.ts` | 3 | Liveness and readiness |
| `leads/lead-status.spec.ts` | 11 | Lead status transitions |
| `notifications/notification-messages.spec.ts` | 3 | Recipients, no self-notification, message text |
| `notifications/notifications.gateway.spec.ts` | 2 | Delivery only to the recipient's room, surviving emit failures; handshake rejected for an unverifiable token |
| `notifications/notifications.service.spec.ts` | 4 | Same-transaction writes, delivery only after commit, listener failures isolated |
| `prisma/pg-connection.spec.ts` | 2 | `?schema=` handling in the connection string |
| `tasks/task-policy.spec.ts` | 6 | Assignee rule; open tasks move with the record's owner |
| `tasks/task.select.spec.ts` | 1 | `isOverdue` is true only for past, unfinished tasks |
| `users/users.service.spec.ts` | 5 | Registration always creates SALES_REP; duplicate emails |

## Backend e2e tests (Jest + Supertest, `backend/test`)

| Suite | Tests | What it checks |
| ----- | ----: | -------------- |
| `app.e2e-spec.ts` | 5 | Health, readiness against PostgreSQL, `/api` prefix, CORS for the configured origin, OpenAPI document |
| `auth.e2e-spec.ts` | 28 | Registration, normalization, duplicate and concurrent registration, attempts to set a role, wrong credentials, missing, invalid, tampered and expired tokens, role changes and deleted users with an existing token |
| `auth-throttle.e2e-spec.ts` | 5 | Login and registration rate limits (429); with `CLIENT_IP_HEADER`, fake `X-Forwarded-For` values are ignored and each client IP has its own limit |
| `leads.e2e-spec.ts` | 17 | CRUD, search, filters, sorting, pagination, duplicates (including concurrent), assignment rules, cross-rep denial, null and unknown fields |
| `deals.e2e-spec.ts` | 14 | Direct deals, conversion including 6 concurrent requests (exactly one succeeds), stage history, rollback consistency, money precision, owner rules, deletion conflicts |
| `tasks.e2e-spec.ts` | 15 | Exactly one linked record, link permissions, upcoming and overdue, task moves on reassignment and unassignment, impossible dates, deletion |
| `dashboard.e2e-spec.ts` | 6 | Aggregation accuracy, empty results, admin vs rep scope |
| `notifications.e2e-spec.ts` | 9 | Persisted with the change, no duplicates for unchanged values, ownership, mark-read and mark-all-read |
| `notifications-realtime.e2e-spec.ts` | 8 | Real Socket.IO clients: authentication, invalid and expired tokens, delivery to the recipient only, multiple tabs, offline persistence and reconnect |

**Isolation:** the e2e tests never touch the development database.
- `test/setup/test-database.ts` uses `TEST_DATABASE_URL`, or `DATABASE_URL` with `_test` appended (`salesflow_crm` becomes `salesflow_crm_test`).
- It refuses any database whose name doesn't end in `_test`, a test database equal to the development database, and non-local hosts (unless `TEST_DATABASE_ALLOW_REMOTE=true` is set for a disposable CI database).
- `test/setup/global-setup.ts` creates the test database if needed and applies the migrations.
- `test/utils/test-app.ts` refuses to reset any database not ending in `_test`.
- Each test file gets a random JWT secret, and `NODE_ENV=test`.

## Browser tests (Playwright, `frontend/e2e/crm-journey.spec.ts`)

Sixteen serial journeys against the real running app, API and database. The admin and two sales reps each use a separate browser context.

1. Sign-in validates input and rejects wrong credentials.
2. Protected routes redirect to sign-in.
3. Registration validates input and creates a sales rep account.
4. Admin and sales rep 1 sign in as separate sessions.
5. The admin creates a lead for rep 1, including validation and duplicate-email errors.
6. Rep 1 is notified in real time and the dashboard updates without a reload.
7. Rep 1 sees the assigned lead, qualifies it and converts it into a deal.
8. Stage changes are recorded in the history and notify the owner in real time.
9. Rep 1 creates linked tasks and updates their status. Completed tasks are never overdue.
10. Dashboard metrics reflect the new records.
11. The admin sees organization-wide data and clear deletion conflicts. This test also deletes a lead immediately after typing a search, which is the race fixed in Phase 6.
12. Rep 2 cannot see or open rep 1's records, in the UI or through the API (404).
13. Notifications persist across reloads, and missed ones are fetched after reconnecting.
14. The layout works on a 390 px phone without horizontal scrolling.
15. Sign-out ends the session and protects every page again.
16. There are no browser console errors and no failed API requests (5xx) during the journey.

**Test data:**
- Everything the tests create is tagged: `@e2e-browser.test` emails and `[e2e-browser]` names.
- The dashboard checks compare rep 1's figures with those read at the start of the run, so the suite also passes on a database that already has data.
- Before and after each run, `npm run test:browser:cleanup` (`backend/prisma/cleanup-browser-e2e.ts`) deletes only those rows, in one transaction.
- The cleanup refuses `NODE_ENV=production` and non-local databases.
- Demo passwords come from `E2E_*_PASSWORD`, or else from `SEED_*_PASSWORD` in `backend/.env`. They are never printed.
- Set `E2E_KEEP_DATA=true` to keep the test data after a run.

**In CI:** the `browser` job in `.github/workflows/ci.yml` runs the same suite in headless Chromium against production builds of the API and web app. It uses a throwaway PostgreSQL service, and a JWT secret and demo passwords generated for each run. When a test fails, it uploads the Playwright traces and screenshots as an artifact and prints the last 100 lines of the server logs in the job log.

## Cloud deployment verification (2026-12-20)

Run against the live deployment: web app on Vercel, API on Render, database on the Neon `live` branch.

| Check | Result |
| ----- | ------ |
| `/api/health`, `/api/health/ready` | 200; the database is up |
| HTTPS | Plain HTTP is redirected (301) |
| Swagger | `/api/docs` and `/api/docs-json` are served (`SWAGGER_ENABLED=true`) |
| Sign-in | All three demo accounts sign in with the cloud passwords, which differ from the local ones. Tokens last 1 hour, and no password hash is returned. Missing or tampered tokens get 401 |
| Permissions | Only the admin lists sales reps (rep: 403). The admin sees all 8 demo leads and each rep sees their own 3. A rep gets 404 for another rep's lead (read or update) and 403 for deletion; unknown fields get 400 |
| CORS | The Vercel address is allowed; other origins are refused |
| Socket.IO over `wss://` | A valid token from the allowed origin connects. A missing token, an invalid token or another origin is refused. One early connection attempt failed; the next 6 succeeded |
| Browser tests | **16 of 16 passed** against the live site (Edge, 1.3 minutes) |
| Rate limit | Blocked from the 11th attempt, including with fake `X-Forwarded-For` or `True-Client-IP` headers. A second network wasn't affected. Details in [DEPLOYMENT.md](DEPLOYMENT.md#rate-limiting-behind-render) |
| Demo data | Unchanged after the run: a fingerprint of all non-test users, leads, deals, tasks and stage history matched before and after. The cleanup removed exactly what the run created, and the 4 demo notifications the run marked as read were set back to unread |
| Database | Migrations applied; 6 CHECK constraints, 9 foreign keys, 7 primary keys and 23 indexes, the same as local. Unencrypted connections are refused |

To run the browser tests against a deployment, set these variables:
- `E2E_BASE_URL` and `E2E_API_URL`: the deployed addresses.
- `E2E_ADMIN_PASSWORD`, `E2E_REP1_PASSWORD`, `E2E_REP2_PASSWORD`: the deployment's demo passwords.
- `DATABASE_URL`: the deployed database, used only by the cleanup.
- `CLEANUP_ALLOW_REMOTE=true`.

The cleanup still deletes only tagged test rows. Test 13 marks rep 1's notifications as read; on shared demo data, set them back to unread afterwards. Restore `docs/screenshots` with `git checkout -- docs/screenshots` after the run.

## Other verification (Phase 6)

| Check | How | Result |
| ----- | --- | ------ |
| Migrations on an empty database | `prisma migrate deploy` into a temporary database, which was then dropped | 6 tables, 9 foreign keys, 6 CHECK constraints, 23 indexes, the same as development |
| Schema drift | `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` | No difference |
| Fresh install | New clone, `npm ci`, documented `.env` setup, separate database and ports | Migrations, seed (run twice, no duplicates), production builds, and 16/16 browser tests against the production builds |
| Safe failure | Starting the API with the `.env.example` placeholder, without `JWT_SECRET`, or without `DATABASE_URL` | Refuses to start and names each problem without printing values. The seed refuses missing passwords and `NODE_ENV=production` |
| Swagger in production | API started with `NODE_ENV=production` | `/api/docs` and `/api/docs-json` return 404 |
| Intermittent test 11 | The deletion step repeated 20 times without the extra wait | 16 failures in 20 before the fix (a stale query reused after a delete); 20 of 20 after |
| Secret scan | Every blob in Git history and every new commit, checked against the real local secret values and JWT-shaped strings | 0 findings |
| Dependency audit | `npm audit` | Runtime dependencies: 0 findings in both apps. Backend development tools: 19 moderate or low |

## Reproducing the results

Start PostgreSQL first (`docker compose up -d`). Then:

```powershell
# Backend: unit, e2e (creates and migrates salesflow_crm_test on first run), lint, types, build
cd backend
npm ci
npm test
npm run test:e2e
npm run lint
npm run typecheck
npx prettier --check src test
npm run build

# Frontend: lint, types, production build
cd ..\frontend
npm ci
npm run lint
npm run typecheck
npm run build
```

Browser tests need the running stack and the seeded demo users:

```powershell
cd backend;  npm run prisma:deploy; npm run db:seed; npm run start:dev    # terminal 1
cd frontend; npm run dev                                                 # terminal 2
cd frontend; npm run test:browser                                        # terminal 3
```

- **Browser:** Microsoft Edge by default. Set `E2E_BROWSER_CHANNEL=chrome`, or `""` to use Playwright's bundled Chromium after `npx playwright install chromium`.
- **Ports:** `E2E_BASE_URL` and `E2E_API_URL` point the tests at another frontend or API.
- **Rate limit:** login is limited to 10 attempts per minute per IP by default, and one browser run signs in 5 times. Wait about a minute between back-to-back runs, or raise `AUTH_RATE_LIMIT` locally.
- **Screenshots:** each run rewrites the screenshots in `docs/screenshots`. They differ only in the random test-data names.
