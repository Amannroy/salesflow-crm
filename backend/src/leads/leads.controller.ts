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
import { CreateLeadDto } from './dto/create-lead.dto';
import { LeadPageDto, LeadResponseDto } from './dto/lead-response.dto';
import { ListLeadsQueryDto } from './dto/list-leads.query';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { LeadsService } from './leads.service';

@ApiTags('leads')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid or expired token' })
@ApiBadRequestResponse({ description: 'Validation failed' })
@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a lead (SALES_REP: assigned to yourself)' })
  @ApiCreatedResponse({ type: LeadResponseDto })
  @ApiForbiddenResponse({ description: 'SALES_REP assigning to someone else' })
  @ApiConflictResponse({ description: 'Email already used by another lead' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLeadDto) {
    return this.leads.create(user, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List leads (SALES_REP: only leads assigned to you)',
  })
  @ApiOkResponse({ type: LeadPageDto })
  @ApiForbiddenResponse({
    description: "SALES_REP filtering by another user's leads",
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListLeadsQueryDto,
  ) {
    return this.leads.findAll(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a lead' })
  @ApiOkResponse({ type: LeadResponseDto })
  @ApiNotFoundResponse({ description: 'Not found or not accessible' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.leads.findOne(user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a lead (only ADMIN can reassign)' })
  @ApiOkResponse({ type: LeadResponseDto })
  @ApiForbiddenResponse({ description: 'SALES_REP reassigning the lead' })
  @ApiNotFoundResponse({ description: 'Not found or not accessible' })
  @ApiConflictResponse({
    description: 'Invalid status change or duplicate email',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadDto,
  ) {
    return this.leads.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a lead (ADMIN only)' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiForbiddenResponse({ description: 'Not an ADMIN' })
  @ApiNotFoundResponse({ description: 'Lead not found' })
  @ApiConflictResponse({ description: 'Lead has a deal or tasks' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.leads.remove(id);
  }
}
