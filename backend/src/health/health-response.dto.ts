import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiProperty({ example: 'ok' })
  status: 'ok';

  @ApiProperty({ example: 'salesflow-crm-api' })
  service: string;

  @ApiProperty({ example: '2026-12-18T10:00:00.000Z' })
  timestamp: string;

  @ApiProperty({ example: 12.34, description: 'Process uptime in seconds' })
  uptime: number;
}

export class ReadinessResponseDto {
  @ApiProperty({ example: 'ok' })
  status: 'ok';

  @ApiProperty({ example: 'up' })
  database: 'up';

  @ApiProperty({ example: '2026-12-18T10:00:00.000Z' })
  timestamp: string;
}
