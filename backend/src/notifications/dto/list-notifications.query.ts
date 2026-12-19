import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { toBoolean } from '../../common/validation';

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'true: only read, false: only unread; omit for all',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isRead?: boolean;
}
