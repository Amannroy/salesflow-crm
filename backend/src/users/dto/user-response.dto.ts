import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../generated/prisma/client';

/** Safe public profile. Deliberately has no passwordHash field. */
export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Asha Verma' })
  name: string;

  @ApiProperty({ example: 'asha@example.com' })
  email: string;

  @ApiProperty({ enum: UserRole, enumName: 'UserRole', example: 'SALES_REP' })
  role: UserRole;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class SalesRepResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Asha Verma' })
  name: string;

  @ApiProperty({ example: 'asha@example.com' })
  email: string;
}
