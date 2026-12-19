import { PartialType } from '@nestjs/swagger';
import { CreateTaskDto } from './create-task.dto';

/** Sending leadId or dealId moves the task to that record (the other link is cleared). */
export class UpdateTaskDto extends PartialType(CreateTaskDto) {}
