import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import type { Tx } from '../common/access';
import { notFound } from '../common/access';
import { pageArgs, Paginated, toPage } from '../common/pagination';
import { CrmEvent, CrmEventsService } from '../events/crm-events';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListNotificationsQueryDto } from './dto/list-notifications.query';
import { RecordNames, toNotification } from './notification-messages';
import {
  NotificationResponse,
  notificationSelect,
} from './notification.select';

type Emit = (...events: CrmEvent[]) => void;
type Listener = (notification: NotificationResponse) => void | Promise<void>;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly created = new EventEmitter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: CrmEventsService,
  ) {}

  /**
   * Runs a business mutation in one database transaction. Events reported
   * through `emit` become notification rows INSIDE that transaction, so a
   * committed change can never lose its notification (and a rolled-back
   * change never leaves one behind). Only after the commit are domain
   * events published and notifications pushed to live listeners (Socket.IO).
   */
  async transaction<T>(fn: (tx: Tx, emit: Emit) => Promise<T>): Promise<T> {
    let events: CrmEvent[] = [];
    let notifications: NotificationResponse[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      events = [];
      const value = await fn(tx, (...e) => events.push(...e));
      notifications = await this.record(tx, events);
      return value;
    });
    this.events.publish(events);
    this.publish(notifications);
    return result;
  }

  /**
   * Convenience form of transaction(): the callback returns its events in
   * `events`, which are recorded and published exactly like emit().
   */
  run<R extends { events: CrmEvent[] }>(
    fn: (tx: Tx) => Promise<R>,
  ): Promise<R> {
    return this.transaction(async (tx, emit) => {
      const result = await fn(tx);
      emit(...result.events);
      return result;
    });
  }

  /** Subscribe to committed notifications. Returns an unsubscribe function. */
  onCreated(listener: Listener): () => void {
    const safe = (n: NotificationResponse) => {
      Promise.resolve()
        .then(() => listener(n))
        .catch((error: unknown) =>
          this.logger.error('Notification listener failed', error),
        );
    };
    this.created.on('notification', safe);
    return () => this.created.off('notification', safe);
  }

  list(
    userId: string,
    q: ListNotificationsQueryDto,
  ): Promise<Paginated<NotificationResponse>> {
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(q.isRead === undefined ? {} : { isRead: q.isRead }),
    };
    return this.prisma
      .$transaction([
        this.prisma.notification.findMany({
          where,
          select: notificationSelect,
          orderBy: [{ createdAt: q.sortOrder ?? 'desc' }, { id: 'desc' }],
          ...pageArgs(q),
        }),
        this.prisma.notification.count({ where }),
      ])
      .then(([rows, total]) => toPage(rows, total, q));
  }

  async unreadCount(userId: string): Promise<{ unread: number }> {
    return {
      unread: await this.prisma.notification.count({
        where: { userId, isRead: false },
      }),
    };
  }

  /** Idempotent: an already-read notification keeps its original readAt. */
  async markRead(userId: string, id: string): Promise<NotificationResponse> {
    await this.prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId },
      select: notificationSelect,
    });
    if (!notification) throw notFound('Notification');
    return notification;
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: count };
  }

  private async record(
    tx: Tx,
    events: CrmEvent[],
  ): Promise<NotificationResponse[]> {
    if (events.length === 0) return [];
    const names = await this.loadNames(tx, events);
    const data = events
      .map((event) => toNotification(event, names))
      .filter((n): n is Prisma.NotificationCreateManyInput => n !== null);
    if (data.length === 0) return [];
    return tx.notification.createManyAndReturn({
      data,
      select: notificationSelect,
    });
  }

  private async loadNames(tx: Tx, events: CrmEvent[]): Promise<RecordNames> {
    const ids = (pick: (e: CrmEvent) => string | undefined) => [
      ...new Set(events.map(pick).filter((id): id is string => !!id)),
    ];
    const leadIds = ids((e) =>
      e.type === 'lead.assigned' ? e.leadId : undefined,
    );
    const dealIds = ids((e) =>
      e.type === 'deal.assigned' || e.type === 'deal.stage_changed'
        ? e.dealId
        : undefined,
    );
    const taskIds = ids((e) =>
      e.type === 'task.assigned' ? e.taskId : undefined,
    );
    // Sequential on purpose: one transaction = one database connection.
    const leads = leadIds.length
      ? await tx.lead.findMany({
          where: { id: { in: leadIds } },
          select: { id: true, name: true },
        })
      : [];
    const deals = dealIds.length
      ? await tx.deal.findMany({
          where: { id: { in: dealIds } },
          select: { id: true, name: true },
        })
      : [];
    const tasks = taskIds.length
      ? await tx.task.findMany({
          where: { id: { in: taskIds } },
          select: { id: true, title: true },
        })
      : [];
    return {
      leads: new Map(leads.map((l) => [l.id, l.name])),
      deals: new Map(deals.map((d) => [d.id, d.name])),
      tasks: new Map(tasks.map((t) => [t.id, t.title])),
    };
  }

  private publish(notifications: NotificationResponse[]): void {
    for (const n of notifications) this.created.emit('notification', n);
  }
}
