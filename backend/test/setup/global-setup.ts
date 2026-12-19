/**
 * Runs once before all e2e test files: makes sure the isolated test
 * database exists and has every migration applied. It never touches the
 * development database (see resolveTestDatabaseUrl).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { PrismaClient } from '../../src/generated/prisma/client';
import { toPgConnectionOptions } from '../../src/prisma/pg-connection';
import { databaseName, resolveTestDatabaseUrl } from './test-database';

export default async function globalSetup(): Promise<void> {
  const testUrl = resolveTestDatabaseUrl();
  const name = databaseName(testUrl);

  await createDatabaseIfMissing(testUrl, name);

  // Apply migrations exactly as production would (no reset, no db push).
  // DATABASE_URL in the child environment overrides backend/.env.
  const backendDir = join(__dirname, '..', '..');
  execFileSync(
    process.execPath,
    [
      join(backendDir, 'node_modules', 'prisma', 'build', 'index.js'),
      'migrate',
      'deploy',
    ],
    {
      cwd: backendDir,
      env: { ...process.env, DATABASE_URL: testUrl },
      stdio: 'pipe',
    },
  );
  console.log(`\n[e2e] test database "${name}" is migrated and ready`);
}

async function createDatabaseIfMissing(testUrl: string, name: string) {
  // Connect to the server's maintenance database to check / create ours.
  const adminUrl = new URL(testUrl);
  adminUrl.pathname = '/postgres';
  const { connectionString } = toPgConnectionOptions(adminUrl.toString());
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    const rows = await prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = ${name}) AS "exists"`;
    if (!rows[0]?.exists) {
      // Identifiers cannot be parameters; `name` matched /^[a-z0-9_]+_test$/.
      await prisma.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
      console.log(`\n[e2e] created test database "${name}"`);
    }
  } finally {
    await prisma.$disconnect();
  }
}
