import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { isAdmin, lockRow, notFound, resolveAssignee } from '../common/access';
import { pageArgs, Paginated, toPage } from '../common/pagination';
import { isPrismaError, PrismaCode } from '../common/prisma-errors';
import { rejectNullFields } from '../common/validation';
import type { CrmEvent } from '../events/crm-events';
import { NotificationsService } from '../notifications/notifications.service';
import { LeadStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { moveOpenTasks } from '../tasks/task-policy';
import { CreateLeadDto } from './dto/create-lead.dto';
import { ListLeadsQueryDto } from './dto/list-leads.query';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { LeadResponse, leadSelect, toLeadResponse } from './lead.select';
import { canTransitionLead } from './lead-status';

const DUPLICATE_EMAIL = 'A lead with this email already exists';

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Record-level scope: a SALES_REP only ever sees leads assigned to them. */
  static scope(user: AuthenticatedUser): Prisma.LeadWhereInput {
    return isAdmin(user) ? {} : { assignedUserId: user.id };
  }

  async create(
    user: AuthenticatedUser,
    dto: CreateLeadDto,
  ): Promise<LeadResponse> {
    const { assignedUserId, ...data } = dto;
    const { lead } = await this.write(async (tx) => {
      const assignee = await resolveAssignee(
        tx,
        user,
        assignedUserId ?? undefined,
        null,
        'leads',
      );
      const lead = await tx.lead.create({
        data: { ...data, assignedUserId: assignee },
        select: leadSelect,
      });
      return { lead, events: assignedEvent(lead.id, assignee, null, user.id) };
    });
    return toLeadResponse(lead, user);
  }

  async findAll(
    user: AuthenticatedUser,
    q: ListLeadsQueryDto,
  ): Promise<Paginated<LeadResponse>> {
    if (!isAdmin(user)) {
      if (q.assignedUserId && q.assignedUserId !== user.id) {
        throw new ForbiddenException(
          'Sales reps can only list their own leads',
        );
      }
      if (q.unassigned) {
        throw new ForbiddenException('Sales reps cannot list unassigned leads');
      }
    }
    const where: Prisma.LeadWhereInput = {
      AND: [
        LeadsService.scope(user),
        q.status ? { status: q.status } : {},
        q.assignedUserId ? { assignedUserId: q.assignedUserId } : {},
        q.unassigned ? { assignedUserId: null } : {},
        q.search
          ? {
              OR: (['name', 'email', 'company'] as const).map((field) => ({
                [field]: { contains: q.search, mode: 'insensitive' },
              })),
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.lead.findMany({
        where,
        select: leadSelect,
        orderBy: [
          {
            [q.sortBy]:
              q.sortOrder ??
              (q.sortBy === 'createdAt' || q.sortBy === 'updatedAt'
                ? 'desc'
                : 'asc'),
          },
          { id: 'asc' },
        ],
        ...pageArgs(q),
      }),
      this.prisma.lead.count({ where }),
    ]);
    return toPage(
      rows.map((row) => toLeadResponse(row, user)),
      total,
      q,
    );
  }

  async findOne(user: AuthenticatedUser, id: string): Promise<LeadResponse> {
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...LeadsService.scope(user) },
      select: leadSelect,
    });
    if (!lead) throw notFound('Lead');
    return toLeadResponse(lead, user);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateLeadDto,
  ): Promise<LeadResponse> {
    rejectNullFields(dto, ['assignedUserId']);
    const { assignedUserId, ...data } = dto;

    const { lead } = await this.write(async (tx) => {
      // Lock first, then check access: a concurrent reassignment cannot
      // change the answer between the check and the update.
      if (!(await lockRow(tx, 'leads', id))) throw notFound('Lead');
      const current = await tx.lead.findFirst({
        where: { id, ...LeadsService.scope(user) },
        select: { status: true, assignedUserId: true },
      });
      if (!current) throw notFound('Lead');

      if (data.status && !canTransitionLead(current.status, data.status)) {
        throw new ConflictException(
          current.status === LeadStatus.CONVERTED
            ? 'A converted lead cannot change status'
            : `Cannot change lead status from ${current.status} to ${data.status}`,
        );
      }

      let assignee = current.assignedUserId;
      if (assignedUserId !== undefined) {
        if (!isAdmin(user)) {
          if (assignedUserId !== user.id) {
            throw new ForbiddenException('Sales reps cannot reassign leads');
          }
        } else {
          assignee =
            assignedUserId === null
              ? null
              : await resolveAssignee(tx, user, assignedUserId, null, 'leads');
        }
      }

      const lead = await tx.lead.update({
        where: { id },
        data: { ...data, assignedUserId: assignee },
        select: leadSelect,
      });
      const events: CrmEvent[] = [];
      if (assignee !== current.assignedUserId) {
        events.push(
          ...assignedEvent(id, assignee, current.assignedUserId, user.id),
          ...(await moveOpenTasks(
            tx,
            { leadId: id },
            current.assignedUserId,
            assignee,
            user.id,
          )),
        );
      }
      return { lead, events };
    });
    return toLeadResponse(lead, user);
  }

  /** ADMIN only (enforced by the controller). Leads with a deal or tasks are kept. */
  async remove(id: string): Promise<void> {
    try {
      await this.prisma.lead.delete({ where: { id } });
    } catch (error) {
      if (isPrismaError(error, PrismaCode.RecordNotFound))
        throw notFound('Lead');
      if (isPrismaError(error, PrismaCode.ForeignKeyViolation)) {
        throw new ConflictException(
          'Lead has a linked deal or tasks and cannot be deleted',
        );
      }
      throw error;
    }
  }

  /** Runs a write transaction and maps the duplicate-email violation to 409. */
  private async write<T extends { events: CrmEvent[] }>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.notifications.run(fn);
    } catch (error) {
      if (isPrismaError(error, PrismaCode.UniqueViolation)) {
        throw new ConflictException(DUPLICATE_EMAIL);
      }
      throw error;
    }
  }
}

function assignedEvent(
  leadId: string,
  assigneeId: string | null,
  previousAssigneeId: string | null,
  actorId: string,
): CrmEvent[] {
  return assigneeId
    ? [
        {
          type: 'lead.assigned',
          leadId,
          assigneeId,
          previousAssigneeId,
          actorId,
        },
      ]
    : [];
}
