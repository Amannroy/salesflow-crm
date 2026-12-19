import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { trimString } from '../../auth/dto/transforms';
import { PaginationQueryDto } from '../../common/pagination';
import { DATE_ONLY, MONEY } from '../../common/validation';
import { DealStage } from '../../generated/prisma/client';

export const DEAL_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'name',
  'value',
  'expectedClosingDate',
  'stage',
] as const;

export class ListDealsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Searches deal name (case-insensitive)' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: DealStage })
  @IsOptional()
  @IsEnum(DealStage)
  stage?: DealStage;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'SALES_REP may only pass their own id',
  })
  @IsOptional()
  @IsUUID()
  ownerId?: string;

  @ApiPropertyOptional({ example: '1000' })
  @IsOptional()
  @Matches(MONEY, { message: 'minValue must be a non-negative amount' })
  minValue?: string;

  @ApiPropertyOptional({ example: '50000' })
  @IsOptional()
  @Matches(MONEY, { message: 'maxValue must be a non-negative amount' })
  maxValue?: string;

  @ApiPropertyOptional({
    example: '2027-01-01',
    description: 'Expected closing date on or after (YYYY-MM-DD)',
  })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'closingFrom must be YYYY-MM-DD' })
  closingFrom?: string;

  @ApiPropertyOptional({
    example: '2027-12-31',
    description: 'Expected closing date on or before (YYYY-MM-DD)',
  })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'closingTo must be YYYY-MM-DD' })
  closingTo?: string;

  @ApiPropertyOptional({ enum: DEAL_SORT_FIELDS, default: 'createdAt' })
  @IsOptional()
  @IsIn(DEAL_SORT_FIELDS)
  sortBy: (typeof DEAL_SORT_FIELDS)[number] = 'createdAt';
}
