# SalesFlow CRM API (backend)

The NestJS API for SalesFlow CRM. See the main [README](../README.md) for setup, [docs/API.md](../docs/API.md) for the API reference and business rules, [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md) for configuration, and [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) and [docs/TESTING.md](../docs/TESTING.md).

Common commands, run in this folder:

```powershell
npm ci
npm run prisma:deploy   # apply migrations
npm run db:seed         # demo users (local databases only)
npm run start:dev       # http://localhost:4000/api, Swagger at /api/docs
npm test                # unit tests
npm run test:e2e        # e2e tests against an isolated *_test database
```
