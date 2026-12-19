import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { toNormalizedEmail, trimString } from '../../auth/dto/transforms';
import {
  EDITABLE_LEAD_STATUSES,
  type EditableLeadStatus,
} from '../lead-status';
import { IsOptionalNotNull } from '../../common/validation';

export class CreateLeadDto {
  @ApiProperty({ example: 'Rahul Mehta', maxLength: 150 })
  @Transform(trimString)
  @IsString()
  @Length(1, 150)
  name: string;

  @ApiProperty({
    example: 'rahul@acme.example',
    description: 'Trimmed and lowercased; globally unique',
  })
  @Transform(toNormalizedEmail)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: '+91 98765 43210' })
  @Transform(trimString)
  @IsString()
  @Matches(/^\+?[0-9][0-9 ()\-.]{4,28}$/, {
    message: 'phone must be a valid phone number',
  })
  phone: string;

  @ApiProperty({ example: 'Acme Corp', maxLength: 150 })
  @Transform(trimString)
  @IsString()
  @Length(1, 150)
  company: string;

  @ApiProperty({ example: 'Website', maxLength: 100 })
  @Transform(trimString)
  @IsString()
  @Length(1, 100)
  source: string;

  @ApiPropertyOptional({
    enum: EDITABLE_LEAD_STATUSES,
    default: 'NEW',
    description: 'CONVERTED is set only by POST /leads/{id}/convert',
  })
  @IsOptionalNotNull()
  @IsIn(EDITABLE_LEAD_STATUSES)
  status?: EditableLeadStatus;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'ADMIN: a sales rep, yourself, or null (unassigned). SALES_REP: omit or your own id.',
  })
  @IsOptional()
  @IsUUID()
  assignedUserId?: string | null;
}
