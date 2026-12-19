import {
  BadRequestException,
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
import { rejectNullFields } from '../common/validation';
import type { CrmEvent } from '../events/crm-events';
import { NotificationsService } from '../notifications/notifications.service';
import { DealsService } from '../deals/deals.service';
import { Prisma, TaskStatus } from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks.query';
import { UpdateTaskDto } from './dto/update-task.dto';
import { assertAssigneeCanAccessLink, TaskLink } from './task-policy';
import { taskSelect, TaskResponse, toTaskResponse } from './task.select';

type Link = TaskLink;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Record-level scope: a SALES_REP sees a task only while it is assigned to
   * them AND they still own its linked lead or deal (see task-policy.ts).
   */
  static scope(user: AuthenticatedUser): Prisma.TaskWhereInput {
    return isAdmin(user)
      ? {}
      : {
          assigneeId: user.id,
          OR: [
            { lead: { assignedUserId: user.id } },
            { deal: { ownerId: user.id } },
          ],
        };
  }

  async create(
    user: AuthenticatedUser,
    dto: CreateTaskDto,
  ): Promise<TaskResponse> {
    const link = requireOneLink(dto.leadId, dto.dealId);
    if (!link) {
      throw new BadRequestException(
        'A task must be linked to exactly one of leadId or dealId',
      );
    }
    const { task } = await this.notifications.run(async (tx) => {
      await this.assertLinkAccessible(tx, user, link);
      const assigneeId = (await resolveAssignee(
        tx,
        user,
        dto.assigneeId,
        user.id,
        'tasks',
      ))!;
      await assertAssigneeCanAccessLink(tx, assigneeId, link);
      const task = await tx.task.create({
        data: {
          title: dto.title,
          description: dto.description,
          dueDate: new Date(dto.dueDate),
          priority: dto.priority,
          status: dto.status,
          assigneeId,
          ...link,
        },
        select: taskSelect,
      });
      return { task, events: taskAssigned(task.id, assigneeId, null, user.id) };
    });

    return toTaskResponse(task);
  }

  async findAll(
    user: AuthenticatedUser,
    q: ListTasksQueryDto,
  ): Promise<Paginated<TaskResponse>> {
    if (!isAdmin(user) && q.assigneeId && q.assigneeId !== user.id) {
      throw new ForbiddenException('Sales reps can only list their own tasks');
    }
    const now = new Date();
    const notCompleted = { not: TaskStatus.COMPLETED };
    const where: Prisma.TaskWhereInput = {
      AND: [
        TasksService.scope(user),
        q.status ? { status: q.status } : {},
        q.priority ? { priority: q.priority } : {},
        q.assigneeId ? { assigneeId: q.assigneeId } : {},
        q.leadId ? { leadId: q.leadId } : {},
        q.dealId ? { dealId: q.dealId } : {},
        q.search ? { title: { contains: q.search, mode: 'insensitive' } } : {},
        q.due === 'overdue'
          ? { dueDate: { lt: now }, status: notCompleted }
          : {},
        q.due === 'upcoming'
          ? { dueDate: { gte: now }, status: notCompleted }
          : {},
      ],
    };
    const defaultOrder =
      q.sortBy === 'createdAt' ||
      q.sortBy === 'updatedAt' ||
      q.sortBy === 'priority'
        ? 'desc'
        : 'asc';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        select: taskSelect,
        orderBy: [{ [q.sortBy]: q.sortOrder ?? defaultOrder }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.task.count({ where }),
    ]);
    return toPage(
      rows.map((row) => toTaskResponse(row, now)),
      total,
      q,
    );
  }

  async findOne(user: AuthenticatedUser, id: string): Promise<TaskResponse> {
    const task = await this.prisma.task.findFirst({
      where: { id, ...TasksService.scope(user) },
      select: taskSelect,
    });
    if (!task) throw notFound('Task');
    return toTaskResponse(task);
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateTaskDto,
  ): Promise<TaskResponse> {
    rejectNullFields(dto, ['description']);
    if (dto.leadId !== undefined && dto.dealId !== undefined) {
      throw new BadRequestException('Send only one of leadId or dealId');
    }
    const link = requireOneLink(dto.leadId, dto.dealId);

    const { task } = await this.notifications.run(async (tx) => {
      if (!(await lockRow(tx, 'tasks', id))) throw notFound('Task');
      const current = await tx.task.findFirst({
        where: { id, ...TasksService.scope(user) },
        select: { assigneeId: true, leadId: true, dealId: true },
      });
      if (!current) throw notFound('Task');

      if (link) await this.assertLinkAccessible(tx, user, link);

      let assigneeId = current.assigneeId;
      if (
        dto.assigneeId !== undefined &&
        dto.assigneeId !== current.assigneeId
      ) {
        if (!isAdmin(user)) {
          throw new ForbiddenException('Sales reps cannot reassign tasks');
        }
        assigneeId = (await resolveAssignee(
          tx,
          user,
          dto.assigneeId,
          null,
          'tasks',
        ))!;
      }
      // The final assignee must be able to see the final linked record.
      if (link || assigneeId !== current.assigneeId) {
        await assertAssigneeCanAccessLink(
          tx,
          assigneeId,
          link ?? (current as TaskLink),
        );
      }

      const task = await tx.task.update({
        where: { id },
        data: {
          title: dto.title,
          description: dto.description,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
          priority: dto.priority,
          status: dto.status,
          assigneeId,
          ...(link ?? {}),
        },
        select: taskSelect,
      });
      const events =
        assigneeId !== current.assigneeId
          ? taskAssigned(id, assigneeId, current.assigneeId, user.id)
          : [];
      return { task, events };
    });
    return toTaskResponse(task);
  }

  /** ADMIN only (enforced by the controller). */
  async remove(id: string): Promise<void> {
    try {
      await this.prisma.task.delete({ where: { id } });
    } catch (error) {
      if (isPrismaError(error, PrismaCode.RecordNotFound))
        throw notFound('Task');
      throw error;
    }
  }

  /**
   * The linked lead or deal must exist and be visible to the user. It is
   * locked FOR SHARE, so it cannot be reassigned or deleted until the task
   * is written. Inaccessible records are reported as not found.
   */
  private async assertLinkAccessible(
    tx: Tx,
    user: AuthenticatedUser,
    link: Link,
  ): Promise<void> {
    if (link.leadId !== null) {
      const visible =
        (await lockRow(tx, 'leads', link.leadId, 'SHARE')) &&
        (await tx.lead.count({
          where: { id: link.leadId, ...LeadsService.scope(user) },
        })) > 0;
      if (!visible) throw notFound('Linked lead');
    } else {
      const visible =
        (await lockRow(tx, 'deals', link.dealId, 'SHARE')) &&
        (await tx.deal.count({
          where: { id: link.dealId, ...DealsService.scope(user) },
        })) > 0;
      if (!visible) throw notFound('Linked deal');
    }
  }
}

function requireOneLink(leadId?: string, dealId?: string): Link | null {
  if (leadId && !dealId) return { leadId, dealId: null };
  if (dealId && !leadId) return { leadId: null, dealId };
  return null;
}

function taskAssigned(
  taskId: string,
  assigneeId: string,
  previousAssigneeId: string | null,
  actorId: string,
): CrmEvent[] {
  return [
    { type: 'task.assigned', taskId, assigneeId, previousAssigneeId, actorId },
  ];
}
