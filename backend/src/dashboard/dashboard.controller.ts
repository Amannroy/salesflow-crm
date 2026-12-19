import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { DashboardService } from './dashboard.service';
import { DashboardSummaryDto } from './dto/dashboard-summary.dto';

@ApiTags('dashboard')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid or expired token' })
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  @ApiOperation({
    summary:
      'CRM summary metrics (ADMIN: organization-wide; SALES_REP: own records)',
    description:
      'Active deals = PROSPECTING, PROPOSAL or NEGOTIATION. Active pipeline value = sum of active deal values (exact decimal string). ' +
      'Overdue tasks = not COMPLETED and due before now. Upcoming tasks = not COMPLETED and due within the next 7 days. ' +
      'All statuses and stages are always present, with 0 / "0.00" when empty.',
  })
  @ApiOkResponse({ type: DashboardSummaryDto })
  summary(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboard.summary(user);
  }
}
