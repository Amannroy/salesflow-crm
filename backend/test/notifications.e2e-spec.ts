import { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { UserRole } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  Actor,
  client,
  createActor,
  leadBody,
  MISSING_ID,
} from './utils/actors';
import { createTestApp, resetDatabase } from './utils/test-app';

interface NotificationBody {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}
interface Page {
  data: NotificationBody[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

describe('Notifications (e2e)', () => {
  let app: INestApplication<App>;
  let api: ReturnType<typeof client>;
  let prisma: PrismaService;
  let admin: Actor;
  let rep1: Actor;
  let rep2: Actor;

  const inbox = async (actor: Actor, query = '') =>
    (await api.get(`/notifications${query}`, actor).expect(200)).body as Page;
  const unread = async (actor: Actor) =>
    (
      (await api.get('/notifications/unread-count', actor).expect(200))
        .body as { unread: number }
    ).unread;
  const createLead = async (
    actor: Actor,
    overrides: Record<string, unknown> = {},
  ) =>
    (
      (await api.post('/leads', leadBody(overrides), actor).expect(201))
        .body as { id: string }
    ).id;
  const createDeal = async (
    actor: Actor,
    overrides: Record<string, unknown> = {},
  ) =>
    (
      (
        await api
          .post(
            '/deals',
            {
              name: 'Big deal',
              value: '10',
              expectedClosingDate: '2027-01-01',
              ...overrides,
            },
            actor,
          )
          .expect(201)
      ).body as { id: string }
    ).id;

  beforeAll(async () => {
    app = await createTestApp();
    api = client(app);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(app);
    admin = await createActor(app, 'admin@example.test', UserRole.ADMIN);
    rep1 = await createActor(app, 'rep1@example.test', UserRole.SALES_REP);
    rep2 = await createActor(app, 'rep2@example.test', UserRole.SALES_REP);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('creation', () => {
    it('notifies a rep when an ADMIN assigns them a lead, deal or task', async () => {
      const leadId = await createLead(admin, {
        name: 'Rahul',
        assignedUserId: rep1.id,
      });
      const dealId = await createDeal(admin, { ownerId: rep1.id });
      await api
        .post(
          '/tasks',
          {
            title: 'Call Rahul',
            dueDate: '2030-01-01T09:00:00Z',
            leadId,
            assigneeId: rep1.id,
          },
          admin,
        )
        .expect(201);

      const { data, meta } = await inbox(rep1);
      expect(meta.total).toBe(3);
      expect(data.map((n) => n.type).sort()).toEqual([
        'DEAL_ASSIGNED',
        'LEAD_ASSIGNED',
        'TASK_ASSIGNED',
      ]);
      const lead = data.find((n) => n.type === 'LEAD_ASSIGNED')!;
      expect(lead).toMatchObject({
        userId: rep1.id,
        title: 'New lead assigned to you',
        message: 'Lead "Rahul" was assigned to you.',
        isRead: false,
        readAt: null,
        metadata: { leadId, actorId: admin.id, previousAssigneeId: null },
      });
      expect(
        data.find((n) => n.type === 'DEAL_ASSIGNED')!.metadata,
      ).toMatchObject({ dealId });
      expect((await inbox(admin)).meta.total).toBe(0);
      expect((await inbox(rep2)).meta.total).toBe(0);
    });

    it('does not notify users about their own actions', async () => {
      const leadId = await createLead(rep1);
      const dealId = await createDeal(rep1);
      await api
        .post(
          '/tasks',
          { title: 'Mine', dueDate: '2030-01-01T09:00:00Z', leadId },
          rep1,
        )
        .expect(201);
      await api
        .patch(`/deals/${dealId}`, { stage: 'PROPOSAL' }, rep1)
        .expect(200);
      expect(await unread(rep1)).toBe(0);
    });

    it('notifies the new owner on reassignment, including moved open tasks', async () => {
      const leadId = await createLead(rep1, { name: 'Moving lead' });
      await api
        .post(
          '/tasks',
          { title: 'Open task', dueDate: '2030-01-01T09:00:00Z', leadId },
          rep1,
        )
        .expect(201);

      await api
        .patch(`/leads/${leadId}`, { assignedUserId: rep2.id }, admin)
        .expect(200);
      const { data } = await inbox(rep2);
      expect(data.map((n) => [n.type, n.title]).sort()).toEqual([
        ['LEAD_ASSIGNED', 'Lead reassigned to you'],
        ['TASK_ASSIGNED', 'Task reassigned to you'],
      ]);
      expect(
        data.find((n) => n.type === 'LEAD_ASSIGNED')!.metadata,
      ).toMatchObject({ previousAssigneeId: rep1.id });
      expect(await unread(rep1)).toBe(0);
    });

    it('notifies the deal owner about stage changes made by someone else, with no duplicates for no-ops', async () => {
      const dealId = await createDeal(rep1, { name: 'Acme renewal' });
      await api
        .patch(`/deals/${dealId}`, { stage: 'PROPOSAL' }, admin)
        .expect(200);
      await api
        .patch(`/deals/${dealId}`, { stage: 'PROPOSAL' }, admin)
        .expect(200); // unchanged
      await api
        .patch(
          `/deals/${dealId}`,
          { ownerId: rep1.id, name: 'Acme renewal' },
          admin,
        )
        .expect(200); // unchanged owner
      const leadId = await createLead(admin, { assignedUserId: rep1.id });
      await api
        .patch(`/leads/${leadId}`, { assignedUserId: rep1.id }, admin)
        .expect(200); // unchanged assignee

      const { data } = await inbox(rep1);
      expect(data.map((n) => n.type).sort()).toEqual([
        'DEAL_STAGE_CHANGED',
        'LEAD_ASSIGNED',
      ]);
      expect(data.find((n) => n.type === 'DEAL_STAGE_CHANGED')).toMatchObject({
        message: 'Deal "Acme renewal" moved from PROSPECTING to PROPOSAL.',
        metadata: {
          dealId,
          previousStage: 'PROSPECTING',
          newStage: 'PROPOSAL',
          actorId: admin.id,
        },
      });
    });

    it('creates nothing when the business change is rolled back', async () => {
      const dealId = await createDeal(rep1);
      // Valid stage change + invalid owner in one request: the whole transaction fails.
      await api
        .patch(`/deals/${dealId}`, { stage: 'WON', ownerId: MISSING_ID }, admin)
        .expect(400);
      // Task assignee who cannot access the lead: rejected, nothing persisted.
      const leadId = await createLead(rep1);
      await api
        .post(
          '/tasks',
          {
            title: 'X',
            dueDate: '2030-01-01T09:00:00Z',
            leadId,
            assigneeId: rep2.id,
          },
          admin,
        )
        .expect(400);

      expect(await prisma.notification.count()).toBe(0);
      expect(await prisma.dealStageHistory.count()).toBe(0);
      expect(await prisma.task.count()).toBe(0);
    });
  });

  describe('reading and ownership', () => {
    let ids: string[];

    beforeEach(async () => {
      for (let i = 0; i < 3; i++)
        await createLead(admin, { assignedUserId: rep1.id });
      await createLead(admin, { assignedUserId: rep2.id });
      ids = (await inbox(rep1)).data.map((n) => n.id);
    });

    it('lists only your own notifications, newest first, with pagination and read filter', async () => {
      const page = await inbox(rep1, '?limit=2&page=1');
      expect(page.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
      expect(
        new Date(page.data[0].createdAt) >= new Date(page.data[1].createdAt),
      ).toBe(true);
      expect((await inbox(rep2)).meta.total).toBe(1);
      expect((await inbox(admin)).meta.total).toBe(0);

      await api.patch(`/notifications/${ids[0]}/read`, {}, rep1).expect(200);
      expect((await inbox(rep1, '?isRead=true')).data.map((n) => n.id)).toEqual(
        [ids[0]],
      );
      expect((await inbox(rep1, '?isRead=false')).meta.total).toBe(2);
      await api.get('/notifications?isRead=maybe', rep1).expect(400);
      await api.get('/notifications?limit=500', rep1).expect(400);
    });

    it('marks one as read idempotently and keeps isRead and readAt consistent', async () => {
      const first = (
        await api.patch(`/notifications/${ids[0]}/read`, {}, rep1).expect(200)
      ).body as NotificationBody;
      expect(first.isRead).toBe(true);
      expect(first.readAt).not.toBeNull();
      const again = (
        await api.patch(`/notifications/${ids[0]}/read`, {}, rep1).expect(200)
      ).body as NotificationBody;
      expect(again.readAt).toBe(first.readAt);
      expect(await unread(rep1)).toBe(2);

      const inconsistent = await prisma.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM notifications WHERE is_read <> (read_at IS NOT NULL)`;
      expect(Number(inconsistent[0].n)).toBe(0);
    });

    it("cannot read or mark another user's notification", async () => {
      await api.patch(`/notifications/${ids[0]}/read`, {}, rep2).expect(404);
      await api.patch(`/notifications/${ids[0]}/read`, {}, admin).expect(404);
      await api
        .patch(`/notifications/${MISSING_ID}/read`, {}, rep1)
        .expect(404);
      await api.patch('/notifications/not-a-uuid/read', {}, rep1).expect(400);
      expect(await unread(rep1)).toBe(3);
      await api.get('/notifications').expect(401);
    });

    it('marks all of your own notifications as read, and only yours', async () => {
      const result = (
        await api.patch('/notifications/read-all', {}, rep1).expect(200)
      ).body as { updated: number };
      expect(result.updated).toBe(3);
      expect(await unread(rep1)).toBe(0);
      expect(await unread(rep2)).toBe(1);
      expect(
        (
          (await api.patch('/notifications/read-all', {}, rep1).expect(200))
            .body as { updated: number }
        ).updated,
      ).toBe(0);
    });
  });
});
