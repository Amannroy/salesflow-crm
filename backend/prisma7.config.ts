// Prisma CLI configuration (migrate, generate, studio).
// Prisma 7 does not read .env files itself, so load backend/.env here when it
// exists. In CI, DATABASE_URL is expected to come from the real environment.
// process.loadEnvFile never overrides variables that are already set, so
// `DATABASE_URL=... prisma migrate deploy` targets that database, not .env's.
import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Run with `npm run db:seed` (prisma db seed). Never runs automatically.
    seed: 'ts-node --transpile-only prisma/seed.ts',
  },
  datasource: {
    // Optional so that `prisma generate` works without a database;
    // migrate commands fail clearly if it is missing.
    url: process.env.DATABASE_URL,
  },
});
