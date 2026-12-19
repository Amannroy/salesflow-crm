import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { LeadStatus } from '../../generated/prisma/client';
import { trimString } from '../../auth/dto/transforms';
import { PaginationQueryDto } from '../../common/pagination';
import { toBoolean } from '../../common/validation';

export const LEAD_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'name',
  'company',
  'status',
] as const;

export class ListLeadsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Searches name, email and company (case-insensitive)',
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: LeadStatus })
  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'SALES_REP may only pass their own id',
  })
  @IsOptional()
  @IsUUID()
  assignedUserId?: string;

  @ApiPropertyOptional({ description: 'ADMIN only: only unassigned leads' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  unassigned?: boolean;

  @ApiPropertyOptional({ enum: LEAD_SORT_FIELDS, default: 'createdAt' })
  @IsOptional()
  @IsIn(LEAD_SORT_FIELDS)
  sortBy: (typeof LEAD_SORT_FIELDS)[number] = 'createdAt';
}
