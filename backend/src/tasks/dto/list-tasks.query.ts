import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { trimString } from '../../auth/dto/transforms';
import { PaginationQueryDto } from '../../common/pagination';
import { TaskPriority, TaskStatus } from '../../generated/prisma/client';

export const TASK_SORT_FIELDS = [
  'dueDate',
  'createdAt',
  'updatedAt',
  'priority',
  'status',
  'title',
] as const;
export const TASK_DUE_FILTERS = ['overdue', 'upcoming'] as const;

export class ListTasksQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Searches title (case-insensitive)' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: TaskStatus })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiPropertyOptional({ enum: TaskPriority })
  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'SALES_REP may only pass their own id',
  })
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  leadId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  dealId?: string;

  @ApiPropertyOptional({
    enum: TASK_DUE_FILTERS,
    description:
      'overdue: due in the past and not completed. upcoming: due now or later and not completed.',
  })
  @IsOptional()
  @IsIn(TASK_DUE_FILTERS)
  due?: (typeof TASK_DUE_FILTERS)[number];

  @ApiPropertyOptional({ enum: TASK_SORT_FIELDS, default: 'dueDate' })
  @IsOptional()
  @IsIn(TASK_SORT_FIELDS)
  sortBy: (typeof TASK_SORT_FIELDS)[number] = 'dueDate';
}
