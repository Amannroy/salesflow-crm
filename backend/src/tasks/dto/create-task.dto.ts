import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { trimString } from '../../auth/dto/transforms';
import { DATE_TIME_WITH_ZONE } from '../../common/validation';
import { TaskPriority, TaskStatus } from '../../generated/prisma/client';

export class CreateTaskDto {
  @ApiProperty({ example: 'Send proposal', maxLength: 200 })
  @Transform(trimString)
  @IsString()
  @Length(1, 200)
  title: string;

  @ApiPropertyOptional({ maxLength: 5000, nullable: true })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({
    example: '2027-01-15T10:00:00Z',
    description: 'ISO 8601 date-time with a time zone (Z or ±hh:mm)',
  })
  @IsString()
  @Matches(DATE_TIME_WITH_ZONE, {
    message:
      'dueDate must be an ISO 8601 date-time with a time zone, e.g. 2027-01-15T10:00:00Z',
  })
  dueDate: string;

  @ApiPropertyOptional({ enum: TaskPriority, default: 'MEDIUM' })
  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({ enum: TaskStatus, default: 'PENDING' })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'ADMIN: a sales rep or yourself (default yourself). SALES_REP: omit or your own id.',
  })
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Exactly one of leadId or dealId',
  })
  @IsOptional()
  @IsUUID()
  leadId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Exactly one of leadId or dealId',
  })
  @IsOptional()
  @IsUUID()
  dealId?: string;
}
