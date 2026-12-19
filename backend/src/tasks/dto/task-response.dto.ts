import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../common/pagination';
import { TaskPriority, TaskStatus } from '../../generated/prisma/client';
import { SalesRepResponseDto } from '../../users/dto/user-response.dto';

export class TaskLinkDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

export class TaskResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) dueDate: Date;
  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority' })
  priority: TaskPriority;
  @ApiProperty({ enum: TaskStatus, enumName: 'TaskStatus' }) status: TaskStatus;
  @ApiProperty({
    description: 'Due date has passed and the task is not completed',
  })
  isOverdue: boolean;
  @ApiProperty({ format: 'uuid' }) assigneeId: string;
  @ApiProperty({ type: SalesRepResponseDto }) assignee: SalesRepResponseDto;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) leadId:
    string | null;
  @ApiProperty({ type: TaskLinkDto, nullable: true }) lead: TaskLinkDto | null;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) dealId:
    string | null;
  @ApiProperty({ type: TaskLinkDto, nullable: true }) deal: TaskLinkDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class TaskPageDto {
  @ApiProperty({ type: TaskResponseDto, isArray: true })
  data: TaskResponseDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}
