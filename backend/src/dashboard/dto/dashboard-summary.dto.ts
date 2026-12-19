import { ApiProperty } from '@nestjs/swagger';

class LeadStatusCountsDto {
  @ApiProperty() NEW: number;
  @ApiProperty() CONTACTED: number;
  @ApiProperty() QUALIFIED: number;
  @ApiProperty() CONVERTED: number;
  @ApiProperty() LOST: number;
}

class LeadMetricsDto {
  @ApiProperty({ example: 42 }) total: number;
  @ApiProperty({
    type: LeadStatusCountsDto,
    description: 'Every status is present, 0 when empty',
  })
  byStatus: LeadStatusCountsDto;
}

class StageMetricDto {
  @ApiProperty() count: number;
  @ApiProperty({ example: '12500.00' }) value: string;
}

class DealStageMetricsDto {
  @ApiProperty({ type: StageMetricDto }) PROSPECTING: StageMetricDto;
  @ApiProperty({ type: StageMetricDto }) PROPOSAL: StageMetricDto;
  @ApiProperty({ type: StageMetricDto }) NEGOTIATION: StageMetricDto;
  @ApiProperty({ type: StageMetricDto }) WON: StageMetricDto;
  @ApiProperty({ type: StageMetricDto }) LOST: StageMetricDto;
}

class DealMetricsDto {
  @ApiProperty() total: number;
  @ApiProperty({ description: 'Deals in PROSPECTING, PROPOSAL or NEGOTIATION' })
  active: number;
  @ApiProperty() won: number;
  @ApiProperty() lost: number;
  @ApiProperty({
    example: '250000.00',
    description: 'Sum of active deal values, exact 2-decimal string',
  })
  activePipelineValue: string;
  @ApiProperty({ example: '90000.00', description: 'Sum of WON deal values' })
  wonValue: string;
  @ApiProperty({ type: DealStageMetricsDto }) byStage: DealStageMetricsDto;
}

class TaskMetricsDto {
  @ApiProperty() total: number;
  @ApiProperty({ description: 'Status PENDING' }) pending: number;
  @ApiProperty({ description: 'Status IN_PROGRESS' }) inProgress: number;
  @ApiProperty({ description: 'Status COMPLETED' }) completed: number;
  @ApiProperty({ description: 'Not completed and due before now' })
  overdue: number;
  @ApiProperty({
    description:
      'Not completed and due within the next upcomingWindowDays days',
  })
  upcoming: number;
  @ApiProperty({ example: 7 }) upcomingWindowDays: number;
}

export class DashboardSummaryDto {
  @ApiProperty({
    enum: ['ORGANIZATION', 'OWN_RECORDS'],
    description: 'ADMIN: ORGANIZATION; SALES_REP: OWN_RECORDS',
  })
  scope: 'ORGANIZATION' | 'OWN_RECORDS';
  @ApiProperty({ type: String, format: 'date-time' }) generatedAt: Date;
  @ApiProperty({ type: LeadMetricsDto }) leads: LeadMetricsDto;
  @ApiProperty({ type: DealMetricsDto }) deals: DealMetricsDto;
  @ApiProperty({ type: TaskMetricsDto }) tasks: TaskMetricsDto;
}
