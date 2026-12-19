import { ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length } from 'class-validator';
import { trimString } from '../../auth/dto/transforms';
import { CreateDealDto } from './create-deal.dto';

/** Deal fields for converting a lead. `name` defaults to "<company> – <lead name>". */
export class ConvertLeadDto extends OmitType(CreateDealDto, ['name'] as const) {
  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Length(1, 150)
  name?: string;
}
