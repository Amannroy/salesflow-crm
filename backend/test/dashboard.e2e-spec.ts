import { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { UserRole } from '../src/generated/prisma/client';
import { Actor, client, createActor, leadBody } from './utils/actors';
import { createTestApp, resetDatabase } from './utils/test-app';

interface Summary {
  scope: string;
  leads: { total: number; byStatus: Record<string, number> };
  deals: {
    total: number;
    active: number;
    won: number;
    lost: number;
    activePipelineValue: string;
    wonValue: string;
    byStage: Record<string, { count: number; value: string }>;
  };
  tasks: Record<string, number>;
}

const HOUR = 3_600_000;
const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();

describe('Dashboard (e2e)', () => {
  let app: INestApplication<App>;
  let api: ReturnType<typeof client>;
  let admin: Actor;
  let rep1: Actor;
  let rep2: Actor;

  const summary = async (actor: Actor) =>
    (await api.get('/dashboard/summary', actor).expect(200)).body as Summary;

  beforeAll(async () => {
    app = await createTestApp();
    api = client(app);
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

  it('requires authentication', async () => {
    await api.get('/dashboard/summary').expect(401);
  });

  it('returns a complete zero-valued structure when there is no data', async () => {
    for (const actor of [admin, rep1]) {
      const s = await summary(actor);
      expect(s.leads).toEqual({
        total: 0,
        byStatus: { NEW: 0, CONTACTED: 0, QUALIFIED: 0, CONVERTED: 0, LOST: 0 },
      });
      expect(s.deals).toMatchObject({
        total: 0,
        active: 0,
        won: 0,
        lost: 0,
        activePipelineValue: '0.00',
        wonValue: '0.00',
      });
      expect(Object.keys(s.deals.byStage)).toEqual([
        'PROSPECTING',
        'PROPOSAL',
        'NEGOTIATION',
        'WON',
        'LOST',
      ]);
      expect(s.deals.byStage.WON).toEqual({ count: 0, value: '0.00' });
      expect(s.tasks).toEqual({
        total: 0,
        pending: 0,
        inProgress: 0,
        completed: 0,
        overdue: 0,
        upcoming: 0,
        upcomingWindowDays: 7,
      });
    }
    expect((await summary(admin)).scope).toBe('ORGANIZATION');
    expect((await summary(rep1)).scope).toBe('OWN_RECORDS');
  });

  describe('with data', () => {
    beforeEach(async () => {
      const lead = async (actor: Actor, status?: string) =>
        (
          (
            await api
              .post('/leads', leadBody(status ? { status } : {}), actor)
              .expect(201)
          ).body as { id: string }
        ).id;
      const deal = async (actor: Actor, value: string, stage: string) =>
        (
          (
            await api
              .post(
                '/deals',
                { name: 'D', value, stage, expectedClosingDate: '2027-01-01' },
                actor,
              )
              .expect(201)
          ).body as { id: string }
        ).id;
      const task = (
        actor: Actor,
        leadId: string,
        dueDate: string,
        status = 'PENDING',
      ) =>
        api
          .post('/tasks', { title: 'T', dueDate, status, leadId }, actor)
          .expect(201);

      const rep1Lead = await lead(rep1);
      await lead(rep1);
      await lead(rep1, 'QUALIFIED');
      const rep2Lead = await lead(rep2, 'LOST');

      await deal(rep1, '100.10', 'PROSPECTING');
      await deal(rep1, '200.20', 'PROPOSAL');
      await deal(rep1, '1000.00', 'WON');
      await deal(rep2, '0.05', 'NEGOTIATION');
      await deal(rep2, '50.00', 'LOST');

      await task(rep1, rep1Lead, inHours(-2)); // overdue
      await task(rep1, rep1Lead, inHours(48)); // upcoming
      await task(rep1, rep1Lead, inHours(240), 'IN_PROGRESS'); // beyond the 7-day window
      await task(rep1, rep1Lead, inHours(-5), 'COMPLETED'); // completed: never overdue
      await task(rep2, rep2Lead, inHours(24)); // upcoming
    });

    it('ADMIN sees organization-wide totals with exact money', async () => {
      const s = await summary(admin);
      expect(s.leads).toEqual({
        total: 4,
        byStatus: { NEW: 2, CONTACTED: 0, QUALIFIED: 1, CONVERTED: 0, LOST: 1 },
      });
      expect(s.deals).toMatchObject({
        total: 5,
        active: 3,
        won: 1,
        lost: 1,
        activePipelineValue: '300.35',
        wonValue: '1000.00',
      });
      expect(s.deals.byStage.NEGOTIATION).toEqual({ count: 1, value: '0.05' });
      expect(s.tasks).toMatchObject({
        total: 5,
        pending: 3,
        inProgress: 1,
        completed: 1,
        overdue: 1,
        upcoming: 2,
      });
    });

    it('SALES_REP sees only their own records', async () => {
      const s1 = await summary(rep1);
      expect(s1.leads).toEqual({
        total: 3,
        byStatus: { NEW: 2, CONTACTED: 0, QUALIFIED: 1, CONVERTED: 0, LOST: 0 },
      });
      expect(s1.deals).toMatchObject({
        total: 3,
        active: 2,
        won: 1,
        lost: 0,
        activePipelineValue: '300.30',
        wonValue: '1000.00',
      });
      expect(s1.tasks).toMatchObject({
        total: 4,
        pending: 2,
        inProgress: 1,
        completed: 1,
        overdue: 1,
        upcoming: 1,
      });

      const s2 = await summary(rep2);
      expect(s2.leads.total).toBe(1);
      expect(s2.deals).toMatchObject({
        total: 2,
        active: 1,
        lost: 1,
        activePipelineValue: '0.05',
      });
      expect(s2.tasks).toMatchObject({ total: 1, upcoming: 1, overdue: 0 });
    });

    it('applies the task visibility policy after a lead is unassigned', async () => {
      const leads = (
        await api.get('/leads?sortBy=createdAt&sortOrder=asc', rep1).expect(200)
      ).body as { data: { id: string }[] };
      await api
        .patch(`/leads/${leads.data[0].id}`, { assignedUserId: null }, admin)
        .expect(200);
      const s1 = await summary(rep1);
      expect(s1.leads.total).toBe(2);
      expect(s1.tasks.total).toBe(0); // all of rep1's tasks were on that lead
      expect((await summary(admin)).tasks.total).toBe(5);
    });
  });

  it('sums large values without floating-point error', async () => {
    for (const value of ['9999999999.99', '0.01', '0.10', '0.20']) {
      await api
        .post(
          '/deals',
          { name: 'Big', value, expectedClosingDate: '2027-01-01' },
          rep1,
        )
        .expect(201);
    }
    expect((await summary(rep1)).deals.activePipelineValue).toBe(
      '10000000000.30',
    );
  });
});
