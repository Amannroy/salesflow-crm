import { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { CrmEvent, CrmEventsService } from '../src/events/crm-events';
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

interface DealBody {
  id: string;
  name: string;
  value: string;
  stage: string;
  expectedClosingDate: string;
  ownerId: string;
  leadId: string | null;
  lead: { id: string; name: string; company: string } | null;
}
interface Page<T> {
  data: T[];
  meta: { total: number };
}
interface HistoryBody {
  previousStage: string;
  newStage: string;
  changedBy: { id: string; name: string };
  createdAt: string;
}

const dealBody = (overrides: Record<string, unknown> = {}) => ({
  name: 'Annual licence',
  value: '125000.50',
  expectedClosingDate: '2027-03-31',
  ...overrides,
});

describe('Deals (e2e)', () => {
  let app: INestApplication<App>;
  let api: ReturnType<typeof client>;
  let prisma: PrismaService;
  let admin: Actor;
  let rep1: Actor;
  let rep2: Actor;
  let events: CrmEvent[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    api = client(app);
    prisma = app.get(PrismaService);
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

  const createDeal = async (
    actor: Actor,
    overrides: Record<string, unknown> = {},
  ) =>
    (await api.post('/deals', dealBody(overrides), actor).expect(201))
      .body as DealBody;

  const qualifiedLead = async (
    actor: Actor,
    overrides: Record<string, unknown> = {},
  ) =>
    (
      await api
        .post('/leads', leadBody({ status: 'QUALIFIED', ...overrides }), actor)
        .expect(201)
    ).body as { id: string };

  describe('create and money', () => {
    it('SALES_REP creates a deal owned by themselves with exact decimal value', async () => {
      const deal = await createDeal(rep1, { value: '9999999999.99' });
      expect(deal).toMatchObject({
        value: '9999999999.99',
        stage: 'PROSPECTING',
        expectedClosingDate: '2027-03-31',
        ownerId: rep1.id,
        leadId: null,
      });
      expect((await createDeal(rep1, { value: 1500.5 })).value).toBe('1500.50');
      expect(events).toContainEqual(
        expect.objectContaining({ type: 'deal.assigned', ownerId: rep1.id }),
      );
    });

    it('rejects negative, too precise or too large values and invalid dates', async () => {
      for (const bad of [
        { value: '-1' },
        { value: -1 },
        { value: '10.555' },
        { value: '1234567890123' },
        { value: 'abc' },
        { expectedClosingDate: '2027-02-30' },
        { expectedClosingDate: '31/03/2027' },
        { stage: 'CLOSED' },
        { stage: null },
        { ownerId: null },
        { leadId: MISSING_ID },
      ]) {
        await api.post('/deals', dealBody(bad), rep1).expect(400);
      }
    });

    it('only ADMIN chooses another owner', async () => {
      await api
        .post('/deals', dealBody({ ownerId: rep2.id }), rep1)
        .expect(403);
      expect((await createDeal(admin, { ownerId: rep2.id })).ownerId).toBe(
        rep2.id,
      );
      expect((await createDeal(admin)).ownerId).toBe(admin.id);
    });
  });

  describe('lead conversion', () => {
    it('converts a QUALIFIED lead in one transaction', async () => {
      const lead = await qualifiedLead(rep1, {
        name: 'Rahul',
        company: 'Acme',
      });
      const deal = (
        await api
          .post(
            `/leads/${lead.id}/convert`,
            { value: '5000', expectedClosingDate: '2027-06-30' },
            rep1,
          )
          .expect(201)
      ).body as DealBody;
      expect(deal).toMatchObject({
        name: 'Acme – Rahul',
        value: '5000.00',
        ownerId: rep1.id,
        leadId: lead.id,
      });
      expect(deal.lead).toEqual({
        id: lead.id,
        name: 'Rahul',
        company: 'Acme',
      });

      const after = (await api.get(`/leads/${lead.id}`, rep1).expect(200))
        .body as { status: string; convertedDealId: string };
      expect(after).toMatchObject({
        status: 'CONVERTED',
        convertedDealId: deal.id,
      });

      // Converted is terminal for manual status changes.
      await api
        .patch(`/leads/${lead.id}`, { status: 'QUALIFIED' }, rep1)
        .expect(409);
    });

    it('converts each lead at most once, even with concurrent requests', async () => {
      const lead = await qualifiedLead(rep1);
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          api.post(
            `/leads/${lead.id}/convert`,
            { value: '100', expectedClosingDate: '2027-01-31' },
            rep1,
          ),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([
        201, 409, 409, 409, 409, 409,
      ]);
      expect(await prisma.deal.count({ where: { leadId: lead.id } })).toBe(1);
    });

    it('rejects leads that are not QUALIFIED, missing, or not accessible', async () => {
      const fresh = (await api.post('/leads', leadBody(), rep1).expect(201))
        .body as { id: string };
      const body = { value: '100', expectedClosingDate: '2027-01-31' };
      await api.post(`/leads/${fresh.id}/convert`, body, rep1).expect(409);
      await api.post(`/leads/${MISSING_ID}/convert`, body, rep1).expect(404);

      const others = await qualifiedLead(rep2);
      await api.post(`/leads/${others.id}/convert`, body, rep1).expect(404);
      await api
        .post(
          `/leads/${others.id}/convert`,
          { ...body, ownerId: rep2.id },
          rep2,
        )
        .expect(201);
    });

    it('SALES_REP cannot convert into a deal owned by someone else; ADMIN defaults to the lead assignee', async () => {
      const lead = await qualifiedLead(rep1);
      const body = { value: '100', expectedClosingDate: '2027-01-31' };
      await api
        .post(`/leads/${lead.id}/convert`, { ...body, ownerId: rep2.id }, rep1)
        .expect(403);
      const deal = (
        await api.post(`/leads/${lead.id}/convert`, body, admin).expect(201)
      ).body as DealBody;
      expect(deal.ownerId).toBe(rep1.id);
    });
  });

  describe('stage changes and history', () => {
    it('records every real stage change with the acting user, in order', async () => {
      const deal = await createDeal(rep1);
      await api
        .patch(`/deals/${deal.id}`, { stage: 'PROPOSAL' }, rep1)
        .expect(200);
      await api
        .patch(
          `/deals/${deal.id}`,
          { stage: 'PROPOSAL', name: 'Renamed' },
          rep1,
        )
        .expect(200); // not a change
      await api
        .patch(`/deals/${deal.id}`, { stage: 'NEGOTIATION' }, admin)
        .expect(200);
      await api.patch(`/deals/${deal.id}`, { value: '1.00' }, rep1).expect(200);

      const history = (
        await api.get(`/deals/${deal.id}/stage-history`, rep1).expect(200)
      ).body as HistoryBody[];
      expect(
        history.map((h) => [h.previousStage, h.newStage, h.changedBy.id]),
      ).toEqual([
        ['PROSPECTING', 'PROPOSAL', rep1.id],
        ['PROPOSAL', 'NEGOTIATION', admin.id],
      ]);
      expect(
        events.filter((e) => e.type === 'deal.stage_changed'),
      ).toHaveLength(2);
    });

    it('keeps history consistent under concurrent stage changes', async () => {
      const deal = await createDeal(rep1);
      const stages = [
        'PROPOSAL',
        'NEGOTIATION',
        'WON',
        'LOST',
        'PROPOSAL',
        'NEGOTIATION',
      ];
      await Promise.all(
        stages.map((stage) =>
          api.patch(`/deals/${deal.id}`, { stage }, rep1).expect(200),
        ),
      );

      const history = (
        await api.get(`/deals/${deal.id}/stage-history`, rep1).expect(200)
      ).body as HistoryBody[];
      // Each entry starts where the previous one ended: no lost or interleaved updates.
      let stage = 'PROSPECTING';
      for (const entry of history) {
        expect(entry.previousStage).toBe(stage);
        stage = entry.newStage;
      }
      const final = (await api.get(`/deals/${deal.id}`, rep1).expect(200))
        .body as DealBody;
      expect(final.stage).toBe(stage);
    });

    it('rolls back the stage change if the update fails', async () => {
      const deal = await createDeal(rep1);
      await api
        .patch(`/deals/${deal.id}`, { stage: 'WON', value: '-5' }, rep1)
        .expect(400);
      await api
        .patch(
          `/deals/${deal.id}`,
          { stage: 'WON', ownerId: MISSING_ID },
          admin,
        )
        .expect(400);
      expect(
        await prisma.dealStageHistory.count({ where: { dealId: deal.id } }),
      ).toBe(0);
      expect(
        (
          (await api.get(`/deals/${deal.id}`, rep1).expect(200))
            .body as DealBody
        ).stage,
      ).toBe('PROSPECTING');
    });
  });

  describe('access control', () => {
    it("hides other reps' deals and history; blocks ownership changes by reps", async () => {
      const deal = await createDeal(rep2);
      await api.get(`/deals/${deal.id}`, rep1).expect(404);
      await api.get(`/deals/${deal.id}/stage-history`, rep1).expect(404);
      await api.patch(`/deals/${deal.id}`, { stage: 'WON' }, rep1).expect(404);
      await api
        .patch(`/deals/${deal.id}`, { ownerId: rep1.id }, rep2)
        .expect(403);

      const moved = (
        await api
          .patch(`/deals/${deal.id}`, { ownerId: rep1.id }, admin)
          .expect(200)
      ).body as DealBody;
      expect(moved.ownerId).toBe(rep1.id);
      await api.get(`/deals/${deal.id}`, rep2).expect(404);
      expect(events).toContainEqual(
        expect.objectContaining({
          type: 'deal.assigned',
          ownerId: rep1.id,
          previousOwnerId: rep2.id,
        }),
      );
    });

    it('hides linked lead and deal details from reps who cannot access them', async () => {
      const lead = await qualifiedLead(rep1);
      const deal = (
        await api
          .post(
            `/leads/${lead.id}/convert`,
            { value: '10', expectedClosingDate: '2027-01-01' },
            rep1,
          )
          .expect(201)
      ).body as DealBody;
      expect(deal.lead?.id).toBe(lead.id);

      // The lead moves to rep2; the deal stays with rep1.
      await api
        .patch(`/leads/${lead.id}`, { assignedUserId: rep2.id }, admin)
        .expect(200);
      const rep1Deal = (await api.get(`/deals/${deal.id}`, rep1).expect(200))
        .body as DealBody;
      expect(rep1Deal).toMatchObject({ leadId: null, lead: null });
      const rep2Lead = (await api.get(`/leads/${lead.id}`, rep2).expect(200))
        .body as { status: string; convertedDealId: string | null };
      expect(rep2Lead).toMatchObject({
        status: 'CONVERTED',
        convertedDealId: null,
      });

      // ADMIN still sees both links.
      expect(
        (
          (await api.get(`/deals/${deal.id}`, admin).expect(200))
            .body as DealBody
        ).leadId,
      ).toBe(lead.id);
      expect(
        (
          (await api.get(`/leads/${lead.id}`, admin).expect(200)).body as {
            convertedDealId: string;
          }
        ).convertedDealId,
      ).toBe(deal.id);
    });

    it('lists, filters, sorts and paginates within scope', async () => {
      await createDeal(rep1, {
        name: 'Small',
        value: '100',
        stage: 'WON',
        expectedClosingDate: '2027-01-15',
      });
      await createDeal(rep1, {
        name: 'Large',
        value: '90000',
        expectedClosingDate: '2027-06-15',
      });
      await createDeal(rep2, { name: 'Other large', value: '80000' });

      expect(
        ((await api.get('/deals', admin).expect(200)).body as Page<DealBody>)
          .meta.total,
      ).toBe(3);
      const own = (
        await api.get('/deals?sortBy=value&sortOrder=asc', rep1).expect(200)
      ).body as Page<DealBody>;
      expect(own.data.map((d) => d.name)).toEqual(['Small', 'Large']);

      const filtered = (
        await api.get('/deals?minValue=50000&search=large', admin).expect(200)
      ).body as Page<DealBody>;
      expect(filtered.meta.total).toBe(2);
      const won = (await api.get('/deals?stage=WON', rep1).expect(200))
        .body as Page<DealBody>;
      expect(won.data.map((d) => d.name)).toEqual(['Small']);
      const dated = (
        await api
          .get('/deals?closingFrom=2027-02-01&closingTo=2027-12-31', rep1)
          .expect(200)
      ).body as Page<DealBody>;
      expect(dated.data.map((d) => d.name)).toEqual(['Large']);
      const paged = (
        await api.get('/deals?limit=1&page=2&sortBy=name', admin).expect(200)
      ).body as Page<DealBody>;
      expect(paged.data.map((d) => d.name)).toEqual(['Other large']);

      await api.get(`/deals?ownerId=${rep2.id}`, rep1).expect(403);
      await api.get('/deals?minValue=-1', admin).expect(400);
    });
  });

  describe('delete', () => {
    it('only ADMIN deletes; deals with history are protected; deleting a converted deal reopens the lead', async () => {
      const plain = await createDeal(rep1);
      await api.delete(`/deals/${plain.id}`, rep1).expect(403);

      const withHistory = await createDeal(rep1);
      await api
        .patch(`/deals/${withHistory.id}`, { stage: 'PROPOSAL' }, rep1)
        .expect(200);
      await api.delete(`/deals/${withHistory.id}`, admin).expect(409);

      const lead = await qualifiedLead(rep1);
      const converted = (
        await api
          .post(
            `/leads/${lead.id}/convert`,
            { value: '1', expectedClosingDate: '2027-01-01' },
            rep1,
          )
          .expect(201)
      ).body as DealBody;
      await api.delete(`/deals/${converted.id}`, admin).expect(204);
      const reopened = (await api.get(`/leads/${lead.id}`, rep1).expect(200))
        .body as { status: string; convertedDealId: null };
      expect(reopened).toMatchObject({
        status: 'QUALIFIED',
        convertedDealId: null,
      });

      await api.delete(`/deals/${plain.id}`, admin).expect(204);
      await api.delete(`/deals/${plain.id}`, admin).expect(404);
    });
  });
});
