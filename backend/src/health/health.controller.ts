import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { HealthResponseDto, ReadinessResponseDto } from './health-response.dto';

@ApiTags('health')
@Public() // health checks must work without a token (load balancers, monitors)
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: is the process up? Deliberately does not touch the database. */
  @Get()
  @ApiOperation({ summary: 'Liveness check for the API' })
  @ApiOkResponse({ type: HealthResponseDto })
  check(): HealthResponseDto {
    return {
      status: 'ok',
      service: 'salesflow-crm-api',
      timestamp: new Date().toISOString(),
      uptime: Number(process.uptime().toFixed(2)),
    };
  }

  /** Readiness: can the API serve requests that need PostgreSQL? */
  @Get('ready')
  @ApiOperation({ summary: 'Readiness check, including a database round-trip' })
  @ApiOkResponse({ type: ReadinessResponseDto })
  @ApiServiceUnavailableResponse({ description: 'Database is unreachable' })
  async ready(): Promise<ReadinessResponseDto> {
    try {
      await this.prisma.ping();
    } catch (error) {
      // Log details server-side only; clients get a generic message.
      this.logger.error(
        'Database readiness check failed',
        error instanceof Error ? error.message : String(error),
      );
      throw new ServiceUnavailableException('Database unavailable');
    }

    return {
      status: 'ok',
      database: 'up',
      timestamp: new Date().toISOString(),
    };
  }
}
