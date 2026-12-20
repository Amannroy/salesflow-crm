/**
 * Removes the data created by the frontend browser tests (frontend/e2e).
 *
 *   npm run test:browser:cleanup
 *
 * The browser tests run against the real development stack, so they tag
 * everything they create:
 *   - lead and user emails end with  @e2e-browser.test
 *   - deal names and task titles start with  [e2e-browser]
 * Only rows carrying those markers (plus deals, tasks, stage history and
 * notifications attached to them) are deleted, in one transaction. Nothing
 * else in the database is touched. It refuses production and remote hosts,
 * like the demo seed, unless CLEANUP_ALLOW_REMOTE=true (used when running
 * the browser tests against a deployed copy).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync } from 'node:fs';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { toPgConnectionOptions } from '../src/prisma/pg-connection';

export const E2E_EMAIL_DOMAIN = '@e2e-browser.test';
export const E2E_NAME_PREFIX = '[e2e-browser]';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function assertSafeTarget(databaseUrl: string): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to clean up test data when NODE_ENV=production.');
  }
  const host = new URL(databaseUrl).hostname;
  if (!LOCAL_HOSTS.has(host) && process.env.CLEANUP_ALLOW_REMOTE !== 'true') {
    throw new Error(
      `Refusing to clean up a non-local database ("${host}"). ` +
        'Set CLEANUP_ALLOW_REMOTE=true to remove only browser-test data there.',
    );
  }
}

/** Notifications whose metadata points at one of the given records. */
function metadataRefs(
  key: string,
  ids: string[],
): Prisma.NotificationWhereInput[] {
  return ids.map((id) => ({ metadata: { path: [key], equals: id } }));
}

async function main(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');
  assertSafeTarget(databaseUrl);

  const { connectionString, schema } = toPgConnectionOptions(databaseUrl);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }, { schema }),
  });

  try {
    const counts = await prisma.$transaction(async (tx) => {
      const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

      const users = ids(
        await tx.user.findMany({
          where: { email: { endsWith: E2E_EMAIL_DOMAIN } },
          select: { id: true },
        }),
      );
      const leads = ids(
        await tx.lead.findMany({
          where: { email: { endsWith: E2E_EMAIL_DOMAIN } },
          select: { id: true },
        }),
      );
      const deals = ids(
        await tx.deal.findMany({
          where: {
            OR: [
              { leadId: { in: leads } },
              { name: { startsWith: E2E_NAME_PREFIX } },
            ],
          },
          select: { id: true },
        }),
      );
      const tasks = ids(
        await tx.task.findMany({
          where: {
            OR: [
              { leadId: { in: leads } },
              { dealId: { in: deals } },
              { title: { startsWith: E2E_NAME_PREFIX } },
            ],
          },
          select: { id: true },
        }),
      );

      const notifications = await tx.notification.deleteMany({
        where: {
          OR: [
            { userId: { in: users } },
            ...metadataRefs('leadId', leads),
            ...metadataRefs('dealId', deals),
            ...metadataRefs('taskId', tasks),
          ],
        },
      });
      const deletedTasks = await tx.task.deleteMany({
        where: { id: { in: tasks } },
      });
      const history = await tx.dealStageHistory.deleteMany({
        where: { dealId: { in: deals } },
      });
      const deletedDeals = await tx.deal.deleteMany({
        where: { id: { in: deals } },
      });
      const deletedLeads = await tx.lead.deleteMany({
        where: { id: { in: leads } },
      });
      const deletedUsers = await tx.user.deleteMany({
        where: { id: { in: users } },
      });
      return {
        notifications: notifications.count,
        tasks: deletedTasks.count,
        stageHistory: history.count,
        deals: deletedDeals.count,
        leads: deletedLeads.count,
        users: deletedUsers.count,
      };
    });
    console.log('Removed browser-test data:', JSON.stringify(counts));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
