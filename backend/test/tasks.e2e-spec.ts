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

interface TaskBody {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string;
  isOverdue: boolean;
  assigneeId: string;
  leadId: string | null;
  dealId: string | null;
  lead: { id: string; name: string } | null;
  deal: { id: string; name: string } | null;
}
interface Page<T> {
  data: T[];
  meta: { total: number };
}

const HOUR = 3_600_000;
const inHours = (hours: number) =>
  new Date(Date.now() + hours * HOUR).toISOString();

describe('Tasks (e2e)', () => {
  let app: INestApplication<App>;
  let api: ReturnType<typeof client>;
  let admin: Actor;
  let rep1: Actor;
  let rep2: Actor;
  let rep1Lead: string;
  let rep2Lead: string;
  let rep1Deal: string;
  let rep2Deal: string;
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
    admin = await createActor(app, 'admin@example.test', UserRole.ADMIN);
    rep1 = await createActor(app, 'rep1@example.test', UserRole.SALES_REP);
    rep2 = await createActor(app, 'rep2@example.test', UserRole.SALES_REP);
    const id = async (res: Promise<{ body: unknown }>) =>
      ((await res).body as { id: string }).id;
    rep1Lead = await id(
      api.post('/leads', leadBody({ name: 'Rep1 lead' }), rep1).expect(201),
    );
    rep2Lead = await id(api.post('/leads', leadBody(), rep2).expect(201));
    const deal = {
      name: 'Rep deal',
      value: '10',
      expectedClosingDate: '2027-01-01',
    };
    rep1Deal = await id(api.post('/deals', deal, rep1).expect(201));
    rep2Deal = await id(api.post('/deals', deal, rep2).expect(201));
    events = [];
  });

  afterAll(async () => {
    await app.close();
  });

  const taskBody = (overrides: Record<string, unknown> = {}) => ({
    title: 'Follow up',
    dueDate: inHours(24),
    leadId: rep1Lead,
    ...overrides,
  });
  const createTask = async (
    actor: Actor,
    overrides: Record<string, unknown> = {},
  ) =>
    (await api.post('/tasks', taskBody(overrides), actor).expect(201))
      .body as TaskBody;

  describe('create and linked records', () => {
    it('SALES_REP creates tasks on their own lead or deal, assigned to themselves', async () => {
      const onLead = await createTask(rep1, {
        description: 'Call back',
        priority: 'HIGH',
      });
      expect(onLead).toMatchObject({
        assigneeId: rep1.id,
        leadId: rep1Lead,
        dealId: null,
        priority: 'HIGH',
        status: 'PENDING',
        isOverdue: false,
        lead: { id: rep1Lead, name: 'Rep1 lead' },
      });
      const onDeal = await createTask(rep1, {
        leadId: undefined,
        dealId: rep1Deal,
      });
      expect(onDeal).toMatchObject({
        leadId: null,
        dealId: rep1Deal,
        deal: { id: rep1Deal, name: 'Rep deal' },
      });
      expect(events.filter((e) => e.type === 'task.assigned')).toHaveLength(2);
    });

    it('requires exactly one linked record', async () => {
      await api
        .post('/tasks', taskBody({ leadId: undefined }), rep1)
        .expect(400);
      await api
        .post('/tasks', taskBody({ dealId: rep1Deal }), rep1)
        .expect(400);
    });

    it("rejects links to missing records or other reps' records", async () => {
      await api
        .post('/tasks', taskBody({ leadId: MISSING_ID }), rep1)
        .expect(404);
      await api
        .post(
          '/tasks',
          taskBody({ leadId: undefined, dealId: MISSING_ID }),
          rep1,
        )
        .expect(404);
      await api
        .post('/tasks', taskBody({ leadId: rep2Lead }), rep1)
        .expect(404);
      await api
        .post('/tasks', taskBody({ leadId: undefined, dealId: rep2Deal }), rep1)
        .expect(404);
    });

    it('SALES_REP cannot assign to others; ADMIN can assign to a sales rep', async () => {
      await api
        .post('/tasks', taskBody({ assigneeId: rep2.id }), rep1)
        .expect(403);
      const assigned = await createTask(admin, {
        leadId: rep2Lead,
        assigneeId: rep2.id,
      });
      expect(assigned.assigneeId).toBe(rep2.id);
      expect(events).toContainEqual(
        expect.objectContaining({
          type: 'task.assigned',
          assigneeId: rep2.id,
          actorId: admin.id,
        }),
      );
    });

    it('validates dates, enums and unknown fields', async () => {
      for (const bad of [
        { dueDate: '2027-01-15' },
        { dueDate: '2027-01-15T10:00:00' }, // no time zone
        { dueDate: 'tomorrow' },
        { priority: 'URGENT' },
        { status: 'DONE' },
        { title: '' },
        { leadId: 'nope' },
        { isOverdue: true },
        { dueDate: '2027-02-30T10:00:00Z' }, // no such day
        { dueDate: '2027-13-01T10:00:00Z' }, // no such month
        { dueDate: '2027-01-15T25:00:00Z' }, // no such hour
        { priority: null },
        { status: null },
        { assigneeId: null },
      ]) {
        await api.post('/tasks', taskBody(bad), rep1).expect(400);
      }
    });
  });

  describe('list filters', () => {
    beforeEach(async () => {
      await createTask(rep1, {
        title: 'Overdue',
        dueDate: inHours(-2),
        priority: 'HIGH',
      });
      await createTask(rep1, {
        title: 'Done late',
        dueDate: inHours(-5),
        status: 'COMPLETED',
      });
      await createTask(rep1, {
        title: 'Soon',
        dueDate: inHours(3),
        leadId: undefined,
        dealId: rep1Deal,
      });
      await createTask(rep1, {
        title: 'Later',
        dueDate: inHours(48),
        status: 'IN_PROGRESS',
      });
      await createTask(rep2, {
        title: 'Rep2 overdue',
        dueDate: inHours(-1),
        leadId: rep2Lead,
      });
    });

    const titles = async (query: string, actor: Actor) =>
      (
        (await api.get(`/tasks${query}`, actor).expect(200))
          .body as Page<TaskBody>
      ).data.map((t) => t.title);

    it('overdue excludes completed tasks; upcoming is future and not completed', async () => {
      expect(await titles('?due=overdue', rep1)).toEqual(['Overdue']);
      expect(await titles('?due=overdue', admin)).toEqual([
        'Overdue',
        'Rep2 overdue',
      ]);
      expect(await titles('?due=upcoming', rep1)).toEqual(['Soon', 'Later']);

      const all = (
        (await api.get('/tasks', rep1).expect(200)).body as Page<TaskBody>
      ).data;
      expect(all.find((t) => t.title === 'Done late')?.isOverdue).toBe(false);
      expect(all.find((t) => t.title === 'Overdue')?.isOverdue).toBe(true);
    });

    it('filters by status, priority, assignee and linked record; sorts by due date', async () => {
      expect(await titles('', rep1)).toEqual([
        'Done late',
        'Overdue',
        'Soon',
        'Later',
      ]);
      expect(await titles('?status=IN_PROGRESS', rep1)).toEqual(['Later']);
      expect(await titles('?priority=HIGH', rep1)).toEqual(['Overdue']);
      expect(await titles(`?dealId=${rep1Deal}`, rep1)).toEqual(['Soon']);
      expect(await titles(`?leadId=${rep2Lead}`, admin)).toEqual([
        'Rep2 overdue',
      ]);
      expect(await titles(`?assigneeId=${rep2.id}`, admin)).toEqual([
        'Rep2 overdue',
      ]);
      expect(
        await titles('?sortBy=title&sortOrder=desc&limit=2', rep1),
      ).toEqual(['Soon', 'Overdue']);
    });

    it("SALES_REP cannot see other reps' tasks through filters", async () => {
      await api.get(`/tasks?assigneeId=${rep2.id}`, rep1).expect(403);
      expect(await titles(`?leadId=${rep2Lead}`, rep1)).toEqual([]);
      await api.get('/tasks?due=late', rep1).expect(400);
    });
  });

  describe('read, update and delete', () => {
    it("hides other reps' tasks and blocks reassignment by reps", async () => {
      const task = await createTask(rep2, { leadId: rep2Lead });
      await api.get(`/tasks/${task.id}`, rep1).expect(404);
      await api
        .patch(`/tasks/${task.id}`, { status: 'COMPLETED' }, rep1)
        .expect(404);
      await api
        .patch(`/tasks/${task.id}`, { assigneeId: rep1.id }, rep2)
        .expect(403);
      await api.get(`/tasks/${task.id}`, admin).expect(200);
    });

    it('SALES_REP updates status and moves the task only to records they can access', async () => {
      const task = await createTask(rep1);
      const done = (
        await api
          .patch(
            `/tasks/${task.id}`,
            { status: 'COMPLETED', dueDate: inHours(-1) },
            rep1,
          )
          .expect(200)
      ).body as TaskBody;
      expect(done).toMatchObject({ status: 'COMPLETED', isOverdue: false });

      const moved = (
        await api
          .patch(`/tasks/${task.id}`, { dealId: rep1Deal }, rep1)
          .expect(200)
      ).body as TaskBody;
      expect(moved).toMatchObject({ leadId: null, dealId: rep1Deal });

      await api
        .patch(`/tasks/${task.id}`, { dealId: rep2Deal }, rep1)
        .expect(404);
      await api
        .patch(
          `/tasks/${task.id}`,
          { leadId: rep1Lead, dealId: rep1Deal },
          rep1,
        )
        .expect(400);
      await api.patch(`/tasks/${task.id}`, { dealId: null }, rep1).expect(400);
      await api.patch(`/tasks/${task.id}`, { title: null }, rep1).expect(400);
      const cleared = (
        await api
          .patch(`/tasks/${task.id}`, { description: null }, rep1)
          .expect(200)
      ).body as { description: null };
      expect(cleared.description).toBeNull();
    });

    it('ADMIN reassigns a task only to someone who can access the linked record', async () => {
      const task = await createTask(rep1);
      // rep2 does not own rep1's lead: the task would expose it.
      await api
        .patch(`/tasks/${task.id}`, { assigneeId: rep2.id }, admin)
        .expect(400);
      await api
        .post('/tasks', taskBody({ assigneeId: rep2.id }), admin)
        .expect(400);
      // Moving the task to rep2's own deal makes the assignment valid.
      events = [];
      await api
        .patch(
          `/tasks/${task.id}`,
          { assigneeId: rep2.id, dealId: rep2Deal },
          admin,
        )
        .expect(200);
      await api.get(`/tasks/${task.id}`, rep1).expect(404);
      await api.get(`/tasks/${task.id}`, rep2).expect(200);
      expect(events).toEqual([
        expect.objectContaining({
          type: 'task.assigned',
          assigneeId: rep2.id,
          previousAssigneeId: rep1.id,
        }),
      ]);
      // An ADMIN may always hold a task.
      await api
        .patch(`/tasks/${task.id}`, { assigneeId: admin.id }, admin)
        .expect(200);
    });

    it('lead reassignment moves open tasks to the new owner; completed tasks stay as hidden history', async () => {
      const open = await createTask(rep1, { title: 'Open' });
      const done = await createTask(rep1, {
        title: 'Done',
        status: 'COMPLETED',
      });
      const adminTask = await createTask(admin, { title: 'Admin own' });
      events = [];

      await api
        .patch(`/leads/${rep1Lead}`, { assignedUserId: rep2.id }, admin)
        .expect(200);

      const moved = (await api.get(`/tasks/${open.id}`, rep2).expect(200))
        .body as TaskBody;
      expect(moved.assigneeId).toBe(rep2.id);
      // rep1 can no longer see anything about the lead through tasks.
      await api.get(`/tasks/${open.id}`, rep1).expect(404);
      await api.get(`/tasks/${done.id}`, rep1).expect(404);
      const rep1Tasks = (
        await api.get(`/tasks?leadId=${rep1Lead}`, rep1).expect(200)
      ).body as Page<TaskBody>;
      expect(rep1Tasks.meta.total).toBe(0);
      // The completed task keeps its assignee (history) and stays visible to ADMIN.
      const history = (await api.get(`/tasks/${done.id}`, admin).expect(200))
        .body as TaskBody;
      expect(history.assigneeId).toBe(rep1.id);
      expect(
        (
          (await api.get(`/tasks/${adminTask.id}`, admin).expect(200))
            .body as TaskBody
        ).assigneeId,
      ).toBe(admin.id);
      expect(events).toContainEqual(
        expect.objectContaining({
          type: 'task.assigned',
          taskId: open.id,
          assigneeId: rep2.id,
          previousAssigneeId: rep1.id,
        }),
      );
    });

    it('deal owner change moves open deal tasks; unassigning a lead hides its tasks from the old rep', async () => {
      const dealTask = await createTask(rep1, {
        leadId: undefined,
        dealId: rep1Deal,
      });
      await api
        .patch(`/deals/${rep1Deal}`, { ownerId: rep2.id }, admin)
        .expect(200);
      expect(
        (
          (await api.get(`/tasks/${dealTask.id}`, rep2).expect(200))
            .body as TaskBody
        ).assigneeId,
      ).toBe(rep2.id);
      await api.get(`/tasks/${dealTask.id}`, rep1).expect(404);

      const leadTask = await createTask(rep1);
      await api
        .patch(`/leads/${rep1Lead}`, { assignedUserId: null }, admin)
        .expect(200);
      await api.get(`/tasks/${leadTask.id}`, rep1).expect(404);
      await api
        .patch(`/tasks/${leadTask.id}`, { status: 'COMPLETED' }, rep1)
        .expect(404);
      // The open task moves to the admin who unassigned the lead, so it is
      // never left with a rep who lost access to the record.
      expect(
        (
          (await api.get(`/tasks/${leadTask.id}`, admin).expect(200))
            .body as TaskBody
        ).assigneeId,
      ).toBe(admin.id);

      // Assigning the lead to another rep hands the open task to them.
      await api
        .patch(`/leads/${rep1Lead}`, { assignedUserId: rep2.id }, admin)
        .expect(200);
      expect(
        (
          (await api.get(`/tasks/${leadTask.id}`, admin).expect(200))
            .body as TaskBody
        ).assigneeId,
      ).toBe(admin.id); // tasks held by an ADMIN stay put
    });

    it('owner changes leave no open task with a rep who cannot see it', async () => {
      // Rep1 holds an open task; the lead goes unassigned and then to rep2.
      const task = await createTask(rep1);
      await api
        .patch(`/leads/${rep1Lead}`, { assignedUserId: null }, admin)
        .expect(200);
      await api
        .patch(`/tasks/${task.id}`, { assigneeId: rep1.id }, admin)
        .expect(400); // rep1 no longer owns the lead
      await api
        .patch(`/leads/${rep1Lead}`, { assignedUserId: rep2.id }, admin)
        .expect(200);
      await api.get(`/tasks/${task.id}`, rep1).expect(404);
      const open = (
        await api
          .get(`/tasks?leadId=${rep1Lead}&status=PENDING`, admin)
          .expect(200)
      ).body as { data: TaskBody[] };
      for (const t of open.data) {
        expect([admin.id, rep2.id]).toContain(t.assigneeId);
      }
    });

    it('only ADMIN deletes tasks', async () => {
      const task = await createTask(rep1);
      await api.delete(`/tasks/${task.id}`, rep1).expect(403);
      await api.delete(`/tasks/${task.id}`, admin).expect(204);
      await api.delete(`/tasks/${task.id}`, admin).expect(404);
      await api.delete('/tasks/not-a-uuid', admin).expect(400);
      await api.delete(`/tasks/${task.id}`).expect(401);
    });
  });
});
