import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../generated/prisma/client';
import { SalesRepResponseDto } from './dto/user-response.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid or expired token' })
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('sales-reps')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'List sales reps for assigning leads, deals and tasks (ADMIN only)',
  })
  @ApiOkResponse({ type: SalesRepResponseDto, isArray: true })
  @ApiForbiddenResponse({ description: 'Authenticated user is not an ADMIN' })
  findSalesReps(): Promise<SalesRepResponseDto[]> {
    return this.users.findSalesReps();
  }
}
