import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { toPgConnectionOptions } from './pg-connection';

/**
 * The application's single Prisma Client instance.
 *
 * It extends PrismaClient, so services inject it and use it directly:
 *   constructor(private readonly prisma: PrismaService) {}
 *   this.prisma.lead.findMany()
 *
 * Prisma 7 talks to PostgreSQL through a driver adapter: PrismaPg wraps a
 * connection pool from the standard `pg` driver.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService) {
    const { connectionString, schema } = toPgConnectionOptions(
      config.getOrThrow<string>('DATABASE_URL'),
    );

    super({
      adapter: new PrismaPg(
        { connectionString, connectionTimeoutMillis: 5_000 },
        { schema },
      ),
    });
  }

  /** Connect at startup so a bad DATABASE_URL fails fast, not on the first request. */
  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Connected to PostgreSQL');
  }

  /** Close the pool on shutdown (requires app.enableShutdownHooks()). */
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Lightweight round-trip used by the readiness check. */
  async ping(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }
}
