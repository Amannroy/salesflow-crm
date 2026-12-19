import { ApiProperty } from '@nestjs/swagger';
import { LeadStatus } from '../../generated/prisma/client';
import { PageMetaDto } from '../../common/pagination';
import { SalesRepResponseDto } from '../../users/dto/user-response.dto';

export class LeadResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiProperty() phone: string;
  @ApiProperty() company: string;
  @ApiProperty() source: string;
  @ApiProperty({ enum: LeadStatus, enumName: 'LeadStatus' }) status: LeadStatus;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  assignedUserId: string | null;
  @ApiProperty({ type: SalesRepResponseDto, nullable: true })
  assignedUser: SalesRepResponseDto | null;
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Deal created from this lead',
  })
  convertedDealId: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class LeadPageDto {
  @ApiProperty({ type: LeadResponseDto, isArray: true })
  data: LeadResponseDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}
