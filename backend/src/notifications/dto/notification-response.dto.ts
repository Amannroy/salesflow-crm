import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../common/pagination';

export class NotificationResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    format: 'uuid',
    description: 'Recipient (always the current user)',
  })
  userId: string;
  @ApiProperty({
    enum: [
      'LEAD_ASSIGNED',
      'DEAL_ASSIGNED',
      'DEAL_STAGE_CHANGED',
      'TASK_ASSIGNED',
    ],
  })
  type: string;
  @ApiProperty({ example: 'New lead assigned to you' }) title: string;
  @ApiProperty({ example: 'Lead "Rahul Mehta" was assigned to you.' })
  message: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    example: {
      leadId: '6f1c2a54-0b8e-4a4f-9d2b-1f7d3c1e9a10',
      actorId: '…',
      previousAssigneeId: null,
    },
    description:
      'Ids of the affected record (leadId / dealId / taskId), actorId and, for stage changes, previousStage/newStage',
  })
  metadata: unknown;
  @ApiProperty() isRead: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  readAt: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
}

export class NotificationPageDto {
  @ApiProperty({ type: NotificationResponseDto, isArray: true })
  data: NotificationResponseDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}

export class UnreadCountDto {
  @ApiProperty({ example: 3 }) unread: number;
}

export class MarkAllReadDto {
  @ApiProperty({ example: 3, description: 'Notifications marked as read' })
  updated: number;
}
