import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../common/pagination';
import { DealStage } from '../../generated/prisma/client';
import { SalesRepResponseDto } from '../../users/dto/user-response.dto';

export class LinkedLeadDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() company: string;
}

export class DealResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({
    example: '125000.50',
    description: 'Exact decimal as a string',
  })
  value: string;
  @ApiProperty({ enum: DealStage, enumName: 'DealStage' }) stage: DealStage;
  @ApiProperty({ example: '2027-03-31' }) expectedClosingDate: string;
  @ApiProperty({ format: 'uuid' }) ownerId: string;
  @ApiProperty({ type: SalesRepResponseDto }) owner: SalesRepResponseDto;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) leadId:
    string | null;
  @ApiProperty({ type: LinkedLeadDto, nullable: true })
  lead: LinkedLeadDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class DealPageDto {
  @ApiProperty({ type: DealResponseDto, isArray: true })
  data: DealResponseDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}

export class StageChangedByDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

export class DealStageHistoryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: DealStage, enumName: 'DealStage' })
  previousStage: DealStage;
  @ApiProperty({ enum: DealStage, enumName: 'DealStage' }) newStage: DealStage;
  @ApiProperty({ type: StageChangedByDto }) changedBy: StageChangedByDto;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
}
