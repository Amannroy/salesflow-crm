import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Global so that every feature module can inject PrismaService without
 * importing PrismaModule again. Exactly one client (and one connection pool)
 * exists for the whole application.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
