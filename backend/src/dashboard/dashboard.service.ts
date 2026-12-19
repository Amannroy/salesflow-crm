import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { isAdmin } from '../common/access';
import { DealsService } from '../deals/deals.service';
import {
  DealStage,
  LeadStatus,
  Prisma,
  TaskStatus,
} from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import { PrismaService } from '../prisma/prisma.service';
import { TasksService } from '../tasks/tasks.service';

/** Deals still in play. WON and LOST are closed. */
export const ACTIVE_DEAL_STAGES: readonly DealStage[] = [
  DealStage.PROSPECTING,
  DealStage.PROPOSAL,
  DealStage.NEGOTIATION,
];
export const UPCOMING_WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;

const zeroCounts = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

/**
 * Summary metrics, scoped exactly like the CRM modules: ADMIN sees the
 * whole organization; a SALES_REP sees only the leads, deals and tasks the
 * list endpoints would show them. Five aggregate queries, no row loading.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: AuthenticatedUser, now = new Date()) {
    const leadWhere = LeadsService.scope(user);
    const dealWhere = DealsService.scope(user);
    const taskWhere = TasksService.scope(user);
    const openTask = { status: { not: TaskStatus.COMPLETED } };
    const upcomingUntil = new Date(
      now.getTime() + UPCOMING_WINDOW_DAYS * DAY_MS,
    );

    const [leadGroups, dealGroups, taskGroups, overdue, upcoming] =
      await this.prisma.$transaction([
        this.prisma.lead.groupBy({
          by: ['status'],
          where: leadWhere,
          _count: { _all: true },
          orderBy: { status: 'asc' },
        }),
        this.prisma.deal.groupBy({
          by: ['stage'],
          where: dealWhere,
          _count: { _all: true },
          _sum: { value: true },
          orderBy: { stage: 'asc' },
        }),
        this.prisma.task.groupBy({
          by: ['status'],
          where: taskWhere,
          _count: { _all: true },
          orderBy: { status: 'asc' },
        }),
        this.prisma.task.count({
          where: { AND: [taskWhere, openTask, { dueDate: { lt: now } }] },
        }),
        this.prisma.task.count({
          where: {
            AND: [
              taskWhere,
              openTask,
              { dueDate: { gte: now, lte: upcomingUntil } },
            ],
          },
        }),
      ]);

    const byStatus = zeroCounts(Object.values(LeadStatus));
    for (const g of leadGroups) byStatus[g.status] = g._count._all;

    const byStage = Object.fromEntries(
      Object.values(DealStage).map((stage) => [
        stage,
        { count: 0, value: new Prisma.Decimal(0) },
      ]),
    ) as Record<DealStage, { count: number; value: Prisma.Decimal }>;
    for (const g of dealGroups) {
      byStage[g.stage] = {
        count: g._count._all,
        value: g._sum.value ?? new Prisma.Decimal(0),
      };
    }
    const sumStages = (stages: readonly DealStage[]) =>
      stages.reduce(
        (acc, s) => acc.plus(byStage[s].value),
        new Prisma.Decimal(0),
      );
    const countStages = (stages: readonly DealStage[]) =>
      stages.reduce((acc, s) => acc + byStage[s].count, 0);

    const taskCounts = zeroCounts(Object.values(TaskStatus));
    for (const g of taskGroups) taskCounts[g.status] = g._count._all;

    return {
      scope: isAdmin(user)
        ? ('ORGANIZATION' as const)
        : ('OWN_RECORDS' as const),
      generatedAt: now,
      leads: {
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        byStatus,
      },
      deals: {
        total: countStages(Object.values(DealStage)),
        active: countStages(ACTIVE_DEAL_STAGES),
        won: byStage.WON.count,
        lost: byStage.LOST.count,
        activePipelineValue: sumStages(ACTIVE_DEAL_STAGES).toFixed(2),
        wonValue: byStage.WON.value.toFixed(2),
        byStage: Object.fromEntries(
          Object.entries(byStage).map(([stage, m]) => [
            stage,
            { count: m.count, value: m.value.toFixed(2) },
          ]),
        ) as Record<DealStage, { count: number; value: string }>,
      },
      tasks: {
        total: Object.values(taskCounts).reduce((a, b) => a + b, 0),
        pending: taskCounts.PENDING,
        inProgress: taskCounts.IN_PROGRESS,
        completed: taskCounts.COMPLETED,
        overdue,
        upcoming,
        upcomingWindowDays: UPCOMING_WINDOW_DAYS,
      },
    };
  }
}
