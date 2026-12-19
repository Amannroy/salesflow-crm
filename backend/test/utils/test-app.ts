import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * Boots the real application (same pipes, guards, CORS and prefix as
 * main.ts) on a random local port, connected to the test database.
 */
export async function createTestApp(
  customize?: (builder: TestingModuleBuilder) => TestingModuleBuilder,
): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (customize) builder = customize(builder);

  const app = (await builder.compile()).createNestApplication();
  configureApp(app);
  // Listening first lets supertest send concurrent requests to one server.
  await app.listen(0, '127.0.0.1');
  return app;
}

/**
 * Empties every application table. Before deleting anything it asks
 * PostgreSQL which database this connection really uses and refuses
 * unless the name ends with "_test": a last line of defence against
 * misconfiguration.
 */
export async function resetDatabase(app: INestApplication): Promise<void> {
  const prisma = app.get(PrismaService);
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`
    SELECT current_database() AS db`;
  if (!db.endsWith('_test')) {
    throw new Error(`Refusing to reset database "${db}": not a test database.`);
  }
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE notifications, deal_stage_history, tasks, deals, leads, users CASCADE',
  );
}
