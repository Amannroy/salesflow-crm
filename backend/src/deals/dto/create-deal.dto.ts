import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsString, IsUUID, Length, Matches } from 'class-validator';
import { trimString } from '../../auth/dto/transforms';
import {
  IsOptionalNotNull,
  DATE_ONLY,
  MONEY,
  toMoneyString,
} from '../../common/validation';
import { DealStage } from '../../generated/prisma/client';

export class CreateDealDto {
  @ApiProperty({ example: 'Acme annual licence', maxLength: 150 })
  @Transform(trimString)
  @IsString()
  @Length(1, 150)
  name: string;

  @ApiProperty({
    type: String,
    example: '125000.50',
    description:
      'Non-negative, up to 12 digits and 2 decimals. Send a string to keep exact precision.',
  })
  @Transform(toMoneyString)
  @IsString()
  @Matches(MONEY, {
    message:
      'value must be a non-negative amount with at most 12 digits and 2 decimal places',
  })
  value: string;

  @ApiProperty({
    example: '2027-03-31',
    description: 'Calendar date (YYYY-MM-DD)',
  })
  @IsString()
  @Matches(DATE_ONLY, {
    message: 'expectedClosingDate must be a date in YYYY-MM-DD format',
  })
  expectedClosingDate: string;

  @ApiPropertyOptional({ enum: DealStage, default: 'PROSPECTING' })
  @IsOptionalNotNull()
  @IsEnum(DealStage)
  stage?: DealStage;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'ADMIN: a sales rep or yourself (default yourself). SALES_REP: omit or your own id.',
  })
  @IsOptionalNotNull()
  @IsUUID()
  ownerId?: string;
}
