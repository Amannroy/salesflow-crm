import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { UserRole } from '../generated/prisma/client';
import { DealsService } from './deals.service';
import { ConvertLeadDto } from './dto/convert-lead.dto';
import { CreateDealDto } from './dto/create-deal.dto';
import {
  DealPageDto,
  DealResponseDto,
  DealStageHistoryDto,
} from './dto/deal-response.dto';
import { ListDealsQueryDto } from './dto/list-deals.query';
import { UpdateDealDto } from './dto/update-deal.dto';

@ApiTags('deals')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid or expired token' })
@ApiBadRequestResponse({ description: 'Validation failed' })
@Controller()
export class DealsController {
  constructor(private readonly deals: DealsService) {}

  @Post('deals')
  @ApiOperation({ summary: 'Create a deal (SALES_REP: owned by yourself)' })
  @ApiCreatedResponse({ type: DealResponseDto })
  @ApiForbiddenResponse({ description: 'SALES_REP naming another owner' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDealDto) {
    return this.deals.create(user, dto);
  }

  @Post('leads/:id/convert')
  @ApiTags('leads')
  @ApiOperation({
    summary:
      'Convert a QUALIFIED lead into a deal (transactional, at most once)',
  })
  @ApiCreatedResponse({ type: DealResponseDto })
  @ApiForbiddenResponse({ description: 'SALES_REP naming another owner' })
  @ApiNotFoundResponse({ description: 'Lead not found or not accessible' })
  @ApiConflictResponse({
    description: 'Lead not QUALIFIED or already converted',
  })
  convert(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConvertLeadDto,
  ) {
    return this.deals.convertLead(user, id, dto);
  }

  @Get('deals')
  @ApiOperation({ summary: 'List deals (SALES_REP: only deals you own)' })
  @ApiOkResponse({ type: DealPageDto })
  @ApiForbiddenResponse({
    description: "SALES_REP filtering by another user's deals",
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDealsQueryDto,
  ) {
    return this.deals.findAll(user, query);
  }

  @Get('deals/:id')
  @ApiOperation({ summary: 'Get a deal' })
  @ApiOkResponse({ type: DealResponseDto })
  @ApiNotFoundResponse({ description: 'Not found or not accessible' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.deals.findOne(user, id);
  }

  @Get('deals/:id/stage-history')
  @ApiOperation({ summary: 'Stage change history of a deal, oldest first' })
  @ApiOkResponse({ type: DealStageHistoryDto, isArray: true })
  @ApiNotFoundResponse({ description: 'Not found or not accessible' })
  stageHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.deals.stageHistory(user, id);
  }

  @Patch('deals/:id')
  @ApiOperation({
    summary:
      'Update a deal; stage changes are recorded (only ADMIN can change owner)',
  })
  @ApiOkResponse({ type: DealResponseDto })
  @ApiForbiddenResponse({ description: 'SALES_REP changing ownership' })
  @ApiNotFoundResponse({ description: 'Not found or not accessible' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDealDto,
  ) {
    return this.deals.update(user, id, dto);
  }

  @Delete('deals/:id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a deal without history or tasks (ADMIN only)',
  })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiForbiddenResponse({ description: 'Not an ADMIN' })
  @ApiNotFoundResponse({ description: 'Deal not found' })
  @ApiConflictResponse({ description: 'Deal has stage history or tasks' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.deals.remove(id);
  }
}
