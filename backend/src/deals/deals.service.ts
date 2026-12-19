import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import {
  isAdmin,
  lockRow,
  notFound,
  resolveAssignee,
  Tx,
} from '../common/access';
import { pageArgs, Paginated, toPage } from '../common/pagination';
import { isPrismaError, PrismaCode } from '../common/prisma-errors';
import { parseDateOnly, rejectNullFields } from '../common/validation';
import type { CrmEvent } from '../events/crm-events';
import { NotificationsService } from '../notifications/notifications.service';
import { LeadStatus, Prisma } from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import { PrismaService } from '../prisma/prisma.service';
import { moveOpenTasks } from '../tasks/task-policy';
import { DealResponse, dealSelect, toDealResponse } from './deal.select';
import { ConvertLeadDto } from './dto/convert-lead.dto';
import { CreateDealDto } from './dto/create-deal.dto';
import { ListDealsQueryDto } from './dto/list-deals.query';
import { UpdateDealDto } from './dto/update-deal.dto';

@Injectable()
export class DealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Record-level scope: a SALES_REP only ever sees deals they own. */
  static scope(user: AuthenticatedUser): Prisma.DealWhereInput {
    return isAdmin(user) ? {} : { ownerId: user.id };
  }

  async create(
    user: AuthenticatedUser,
    dto: CreateDealDto,
  ): Promise<DealResponse> {
    const { deal } = await this.notifications.run(async (tx) => {
      const ownerId = (await resolveAssignee(
        tx,
        user,
        dto.ownerId,
        user.id,
        'deals',
      ))!;
      const deal = await tx.deal.create({
        data: {
          name: dto.name,
          value: dto.value,
          stage: dto.stage,
          expectedClosingDate: parseDateOnly(dto.expectedClosingDate),
          ownerId,
        },
        select: dealSelect,
      });
      return { deal, events: ownerAssigned(deal.id, ownerId, null, user.id) };
    });
    return toDealResponse(deal, user);
  }

  /**
   * Converts a QUALIFIED lead into a deal in one transaction: the lead row is
   * locked, so of two concurrent conversions the second waits, then sees
   * CONVERTED and gets 409. The unique index on deals.lead_id is a backstop.
   */
  async convertLead(
    user: AuthenticatedUser,
    leadId: string,
    dto: ConvertLeadDto,
  ): Promise<DealResponse> {
    let deal: Prisma.DealGetPayload<{ select: typeof dealSelect }>;
    try {
      ({ deal } = await this.notifications.run(async (tx) => {
        if (!(await lockRow(tx, 'leads', leadId))) throw notFound('Lead');
        const lead = await tx.lead.findFirst({
          where: { id: leadId, ...LeadsService.scope(user) },
          select: {
            name: true,
            company: true,
            status: true,
            assignedUserId: true,
            deal: { select: { id: true } },
          },
        });
        if (!lead) throw notFound('Lead');
        if (lead.deal || lead.status === LeadStatus.CONVERTED) {
          throw new ConflictException('Lead has already been converted');
        }
        if (lead.status !== LeadStatus.QUALIFIED) {
          throw new ConflictException(
            `Only QUALIFIED leads can be converted (current status: ${lead.status})`,
          );
        }

        const ownerId = (await resolveAssignee(
          tx,
          user,
          dto.ownerId,
          lead.assignedUserId ?? user.id,
          'deals',
        ))!;
        const created = await tx.deal.create({
          data: {
            name: dto.name ?? `${lead.company} – ${lead.name}`.slice(0, 150),
            value: dto.value,
            stage: dto.stage,
            expectedClosingDate: parseDateOnly(dto.expectedClosingDate),
            ownerId,
            leadId,
          },
          select: dealSelect,
        });
        await tx.lead.update({
          where: { id: leadId },
          data: { status: LeadStatus.CONVERTED },
        });
        return {
          deal: created,
          events: ownerAssigned(created.id, ownerId, null, user.id),
        };
      }));
    } catch (error) {
      if (isPrismaError(error, PrismaCode.UniqueViolation)) {
        throw new ConflictException('Lead has already been converted');
      }
      throw error;
    }

    return toDealResponse(deal, user);
  }

  async findAll(
    user: AuthenticatedUser,
    q: ListDealsQueryDto,
  ): Promise<Paginated<DealResponse>> {
    if (!isAdmin(user) && q.ownerId && q.ownerId !== user.id) {
      throw new ForbiddenException('Sales reps can only list their own deals');
    }
    const where: Prisma.DealWhereInput = {
      AND: [
        DealsService.scope(user),
        q.stage ? { stage: q.stage } : {},
        q.ownerId ? { ownerId: q.ownerId } : {},
        q.search ? { name: { contains: q.search, mode: 'insensitive' } } : {},
        q.minValue ? { value: { gte: q.minValue } } : {},
        q.maxValue ? { value: { lte: q.maxValue } } : {},
        q.closingFrom
          ? { expectedClosingDate: { gte: parseDateOnly(q.closingFrom) } }
          : {},
        q.closingTo
          ? { expectedClosingDate: { lte: parseDateOnly(q.closingTo) } }
          : {},
      ],
    };
    const defaultOrder = ['createdAt', 'updatedAt', 'value'].includes(q.sortBy)
      ? 'desc'
      : 'asc';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.deal.findMany({
        where,
        select: dealSelect,
        orderBy: [{ [q.sortBy]: q.sortOrder ?? defaultOrder }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.deal.count({ where }),
    ]);
    return toPage(
      rows.map((row) => toDealResponse(row, user)),
      total,
      q,
    );
  }

  async findOne(user: AuthenticatedUser, id: string): Promise<DealResponse> {
    const deal = await this.prisma.deal.findFirst({
      where: { id, ...DealsService.scope(user) },
      select: dealSelect,
    });
    if (!deal) throw notFound('Deal');
    return toDealResponse(deal, user);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateDealDto,
  ): Promise<DealResponse> {
    rejectNullFields(dto);
    const { deal } = await this.notifications.run(async (tx) => {
      const current = await this.lockAccessible(tx, user, id);

      let ownerId = current.ownerId;
      if (dto.ownerId !== undefined && dto.ownerId !== current.ownerId) {
        if (!isAdmin(user)) {
          throw new ForbiddenException(
            'Sales reps cannot change deal ownership',
          );
        }
        ownerId = (await resolveAssignee(
          tx,
          user,
          dto.ownerId,
          null,
          'deals',
        ))!;
      }
      const stageChanged =
        dto.stage !== undefined && dto.stage !== current.stage;

      const deal = await tx.deal.update({
        where: { id },
        data: {
          name: dto.name,
          value: dto.value,
          stage: dto.stage,
          expectedClosingDate: dto.expectedClosingDate
            ? parseDateOnly(dto.expectedClosingDate)
            : undefined,
          ownerId,
        },
        select: dealSelect,
      });

      const events: CrmEvent[] = [];
      if (stageChanged) {
        // Same transaction as the update: history can never disagree with the deal.
        await tx.dealStageHistory.create({
          data: {
            dealId: id,
            previousStage: current.stage,
            newStage: deal.stage,
            changedById: user.id,
          },
        });
        events.push({
          type: 'deal.stage_changed',
          dealId: id,
          ownerId: deal.ownerId,
          previousStage: current.stage,
          newStage: deal.stage,
          actorId: user.id,
        });
      }
      if (ownerId !== current.ownerId) {
        events.push(
          ...ownerAssigned(id, ownerId, current.ownerId, user.id),
          ...(await moveOpenTasks(
            tx,
            { dealId: id },
            current.ownerId,
            ownerId,
            user.id,
          )),
        );
      }
      return { deal, events };
    });
    return toDealResponse(deal, user);
  }

  async stageHistory(user: AuthenticatedUser, id: string) {
    const deal = await this.prisma.deal.findFirst({
      where: { id, ...DealsService.scope(user) },
      select: { id: true },
    });
    if (!deal) throw notFound('Deal');
    return this.prisma.dealStageHistory.findMany({
      where: { dealId: id },
      select: {
        id: true,
        previousStage: true,
        newStage: true,
        createdAt: true,
        changedBy: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * ADMIN only (enforced by the controller). Deals with stage history or
   * tasks are kept, so history is never deleted. Deleting a deal made from a
   * lead returns that lead to QUALIFIED in the same transaction.
   */
  async remove(id: string): Promise<void> {
    try {
      await this.prisma.$transaction(async (tx) => {
        if (!(await lockRow(tx, 'deals', id))) throw notFound('Deal');
        const deal = await tx.deal.findUniqueOrThrow({
          where: { id },
          select: {
            leadId: true,
            _count: { select: { stageHistory: true, tasks: true } },
          },
        });
        if (deal._count.stageHistory > 0 || deal._count.tasks > 0) {
          throw new ConflictException(
            'Deal has stage history or tasks and cannot be deleted',
          );
        }
        await tx.deal.delete({ where: { id } });
        if (deal.leadId) {
          await tx.lead.update({
            where: { id: deal.leadId },
            data: { status: LeadStatus.QUALIFIED },
          });
        }
      });
    } catch (error) {
      if (isPrismaError(error, PrismaCode.ForeignKeyViolation)) {
        throw new ConflictException(
          'Deal has stage history or tasks and cannot be deleted',
        );
      }
      throw error;
    }
  }

  private async lockAccessible(tx: Tx, user: AuthenticatedUser, id: string) {
    if (!(await lockRow(tx, 'deals', id))) throw notFound('Deal');
    const deal = await tx.deal.findFirst({
      where: { id, ...DealsService.scope(user) },
      select: { stage: true, ownerId: true },
    });
    if (!deal) throw notFound('Deal');
    return deal;
  }
}

function ownerAssigned(
  dealId: string,
  ownerId: string,
  previousOwnerId: string | null,
  actorId: string,
): CrmEvent[] {
  return [{ type: 'deal.assigned', dealId, ownerId, previousOwnerId, actorId }];
}
