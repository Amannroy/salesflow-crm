import { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { CrmEvent, CrmEventsService } from '../src/events/crm-events';
import { UserRole } from '../src/generated/prisma/client';
import {
  Actor,
  client,
  createActor,
  leadBody,
  MISSING_ID,
} from './utils/actors';
import { createTestApp, resetDatabase } from './utils/test-app';

interface LeadBody {
  id: string;
  email: string;
  status: string;
  assignedUserId: string | null;
  assignedUser: { id: string; name: string; email: string } | null;
  convertedDealId: string | null;
}
interface Page<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('Leads (e2e)', () => {
  let app: INestApplication<App>;
  let api: ReturnType<typeof client>;
  let admin: Actor;
  let rep1: Actor;
  let rep2: Actor;
  let events: CrmEvent[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    api = client(app);
    app.get(CrmEventsService).subscribe((e) => {
      events.push(e);
    });
  });

  beforeEach(async () => {
    await resetDatabase(app);
    events = [];
    admin = await createActor(app, 'admin@example.test', UserRole.ADMIN);
    rep1 = await createActor(app, 'rep1@example.test', UserRole.SALES_REP);
    rep2 = await createActor(app, 'rep2@example.test', UserRole.SALES_REP);
  });

  afterAll(async () => {
    await app.close();
  });

  const createLead = async (
    actor: Actor,
    overrides: Record<string, unknown> = {},
  ) =>
    (await api.post('/leads', leadBody(overrides), actor).expect(201))
      .body as LeadBody;

  describe('create', () => {
    it('SALES_REP creates a lead assigned to themselves, with a normalized email', async () => {
      const lead = await createLead(rep1, {
        email: '  Mixed.Case@Example.TEST ',
      });
      expect(lead).toMatchObject({
        email: 'mixed.case@example.test',
        status: 'NEW',
        assignedUserId: rep1.id,
        convertedDealId: null,
      });
      expect(lead.assignedUser).toEqual({
        id: rep1.id,
        name: 'rep1',
        email: 'rep1@example.test',
      });
      expect(events).toEqual([
        expect.objectContaining({ type: 'lead.assigned', assigneeId: rep1.id }),
      ]);
    });

    it('SALES_REP cannot assign a new lead to another user', async () => {
      await api
        .post('/leads', leadBody({ assignedUserId: rep2.id }), rep1)
        .expect(403);
    });

    it('ADMIN creates unassigned leads or assigns them to a sales rep', async () => {
      expect((await createLead(admin)).assignedUserId).toBeNull();
      expect(
        (await createLead(admin, { assignedUserId: rep2.id })).assignedUserId,
      ).toBe(rep2.id);
    });

    it('ADMIN cannot assign to a missing user or to another admin', async () => {
      const otherAdmin = await createActor(
        app,
        'admin2@example.test',
        UserRole.ADMIN,
      );
      await api
        .post('/leads', leadBody({ assignedUserId: MISSING_ID }), admin)
        .expect(400);
      await api
        .post('/leads', leadBody({ assignedUserId: otherAdmin.id }), admin)
        .expect(400);
    });

    it('rejects duplicate emails regardless of case (409), including concurrent creates', async () => {
      await createLead(rep1, { email: 'dup@example.test' });
      await api
        .post('/leads', leadBody({ email: 'DUP@example.test' }), rep2)
        .expect(409);

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          api.post('/leads', leadBody({ email: 'race@example.test' }), rep1),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([
        201, 409, 409, 409, 409,
      ]);
    });

    it('rejects invalid input, CONVERTED status and unknown fields', async () => {
      for (const bad of [
        { email: 'not-an-email' },
        { name: '' },
        { phone: 'call me' },
        { status: 'CONVERTED' },
        { status: 'WHATEVER' },
        { status: null },
        { assignedUserId: 'not-a-uuid' },
        { createdAt: '2020-01-01T00:00:00Z' },
      ]) {
        await api.post('/leads', leadBody(bad), admin).expect(400);
      }
    });

    it('requires authentication', async () => {
      await api.post('/leads', leadBody()).expect(401);
      await api.get('/leads').expect(401);
    });
  });

  describe('list', () => {
    beforeEach(async () => {
      await createLead(rep1, {
        name: 'Alpha One',
        company: 'Globex',
        status: 'CONTACTED',
      });
      await createLead(rep1, { name: 'Beta Two', company: 'Initech' });
      await createLead(rep2, { name: 'Gamma Three', company: 'Globex' });
      await createLead(admin, { name: 'Delta Four', company: 'Umbrella' });
    });

    it('ADMIN sees all leads; SALES_REP only their own', async () => {
      expect(
        ((await api.get('/leads', admin).expect(200)).body as Page<LeadBody>)
          .meta.total,
      ).toBe(4);
      const own = (await api.get('/leads', rep1).expect(200))
        .body as Page<LeadBody>;
      expect(own.meta.total).toBe(2);
      expect(own.data.every((l) => l.assignedUserId === rep1.id)).toBe(true);
    });

    it('searches, filters by status/assignee/unassigned, sorts and paginates', async () => {
      const search = (await api.get('/leads?search=GLOBEX', admin).expect(200))
        .body as Page<LeadBody>;
      expect(search.meta.total).toBe(2);

      const contacted = (
        await api.get('/leads?status=CONTACTED', admin).expect(200)
      ).body as Page<LeadBody>;
      expect(contacted.data.map((l) => l.status)).toEqual(['CONTACTED']);

      const byRep2 = (
        await api.get(`/leads?assignedUserId=${rep2.id}`, admin).expect(200)
      ).body as Page<LeadBody>;
      expect(byRep2.meta.total).toBe(1);

      const unassigned = (
        await api.get('/leads?unassigned=true', admin).expect(200)
      ).body as Page<LeadBody>;
      expect(unassigned.data).toHaveLength(1);
      expect(unassigned.data[0].assignedUserId).toBeNull();

      const page = (
        await api
          .get('/leads?sortBy=name&sortOrder=asc&limit=3&page=2', admin)
          .expect(200)
      ).body as Page<LeadBody & { name: string }>;
      expect(page.meta).toEqual({ page: 2, limit: 3, total: 4, totalPages: 2 });
      expect(page.data.map((l) => l.name)).toEqual(['Gamma Three']);
    });

    it("SALES_REP cannot list another user's or unassigned leads through filters", async () => {
      await api.get(`/leads?assignedUserId=${rep2.id}`, rep1).expect(403);
      await api.get('/leads?unassigned=true', rep1).expect(403);
      const search = (await api.get('/leads?search=Gamma', rep1).expect(200))
        .body as Page<LeadBody>;
      expect(search.meta.total).toBe(0);
    });

    it('validates pagination and sort parameters', async () => {
      for (const q of [
        'limit=0',
        'limit=101',
        'page=0',
        'page=abc',
        'sortBy=passwordHash',
        'sortOrder=up',
        'status=nope',
        'unassigned=yes',
        'foo=bar',
      ]) {
        await api.get(`/leads?${q}`, admin).expect(400);
      }
    });
  });

  describe('read, update and delete', () => {
    it("hides other reps' leads by id (404) and validates ids", async () => {
      const lead = await createLead(rep2);
      await api.get(`/leads/${lead.id}`, rep1).expect(404);
      await api
        .patch(`/leads/${lead.id}`, { name: 'Hijack' }, rep1)
        .expect(404);
      await api.get(`/leads/${lead.id}`, rep2).expect(200);
      await api.get(`/leads/${lead.id}`, admin).expect(200);
      await api.get(`/leads/${MISSING_ID}`, admin).expect(404);
      await api.get('/leads/not-a-uuid', admin).expect(400);
    });

    it('SALES_REP updates their own lead but cannot reassign it', async () => {
      const lead = await createLead(rep1);
      const updated = (
        await api
          .patch(
            `/leads/${lead.id}`,
            { status: 'CONTACTED', company: 'New Co' },
            rep1,
          )
          .expect(200)
      ).body as LeadBody & { company: string };
      expect(updated).toMatchObject({ status: 'CONTACTED', company: 'New Co' });

      await api
        .patch(`/leads/${lead.id}`, { assignedUserId: rep2.id }, rep1)
        .expect(403);
      await api
        .patch(`/leads/${lead.id}`, { assignedUserId: null }, rep1)
        .expect(403);
      await api
        .patch(`/leads/${lead.id}`, { assignedUserId: rep1.id }, rep1)
        .expect(200);
    });

    it('ADMIN assigns, reassigns and unassigns; reassignment takes access away immediately', async () => {
      const lead = await createLead(admin);
      events = [];
      await api
        .patch(`/leads/${lead.id}`, { assignedUserId: rep1.id }, admin)
        .expect(200);
      await api.get(`/leads/${lead.id}`, rep1).expect(200);

      await api
        .patch(`/leads/${lead.id}`, { assignedUserId: rep2.id }, admin)
        .expect(200);
      await api.get(`/leads/${lead.id}`, rep1).expect(404);
      await api.get(`/leads/${lead.id}`, rep2).expect(200);
      expect(events).toEqual([
        expect.objectContaining({
          type: 'lead.assigned',
          assigneeId: rep1.id,
          previousAssigneeId: null,
        }),
        expect.objectContaining({
          type: 'lead.assigned',
          assigneeId: rep2.id,
          previousAssigneeId: rep1.id,
        }),
      ]);

      const unassigned = (
        await api
          .patch(`/leads/${lead.id}`, { assignedUserId: null }, admin)
          .expect(200)
      ).body as LeadBody;
      expect(unassigned.assignedUserId).toBeNull();
    });

    it('enforces status transitions and never allows CONVERTED by update', async () => {
      const lead = await createLead(rep1);
      await api
        .patch(`/leads/${lead.id}`, { status: 'CONVERTED' }, admin)
        .expect(400);
      await api
        .patch(`/leads/${lead.id}`, { status: 'LOST' }, rep1)
        .expect(200);
      await api
        .patch(`/leads/${lead.id}`, { status: 'QUALIFIED' }, rep1)
        .expect(409);
      await api.patch(`/leads/${lead.id}`, { status: 'NEW' }, rep1).expect(200);
    });

    it('rejects nulls for required fields and duplicate emails on update', async () => {
      const a = await createLead(rep1, { email: 'a@example.test' });
      await createLead(rep1, { email: 'b@example.test' });
      await api.patch(`/leads/${a.id}`, { name: null }, rep1).expect(400);
      await api
        .patch(`/leads/${a.id}`, { email: 'B@example.test' }, rep1)
        .expect(409);
    });

    it('only ADMIN deletes; leads with tasks are protected (409)', async () => {
      const lead = await createLead(rep1);
      await api.delete(`/leads/${lead.id}`, rep1).expect(403);

      await api
        .post(
          '/tasks',
          { title: 'Call', dueDate: '2030-01-01T09:00:00Z', leadId: lead.id },
          rep1,
        )
        .expect(201);
      await api.delete(`/leads/${lead.id}`, admin).expect(409);

      const other = await createLead(rep1);
      await api.delete(`/leads/${other.id}`, admin).expect(204);
      await api.delete(`/leads/${other.id}`, admin).expect(404);
    });
  });
});
