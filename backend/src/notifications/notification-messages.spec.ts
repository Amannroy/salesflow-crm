import { DealStage } from '../generated/prisma/client';
import { RecordNames, toNotification } from './notification-messages';

const names: RecordNames = {
  leads: new Map([['l1', 'Rahul']]),
  deals: new Map([['d1', 'Acme renewal']]),
  tasks: new Map([['t1', 'Call back']]),
};

describe('toNotification', () => {
  it('addresses assignments to the new assignee, with reassignment wording', () => {
    expect(
      toNotification(
        {
          type: 'lead.assigned',
          leadId: 'l1',
          assigneeId: 'u1',
          previousAssigneeId: null,
          actorId: 'a',
        },
        names,
      ),
    ).toMatchObject({
      userId: 'u1',
      type: 'LEAD_ASSIGNED',
      title: 'New lead assigned to you',
      message: 'Lead "Rahul" was assigned to you.',
    });
    expect(
      toNotification(
        {
          type: 'task.assigned',
          taskId: 't1',
          assigneeId: 'u2',
          previousAssigneeId: 'u1',
          actorId: 'a',
        },
        names,
      ),
    ).toMatchObject({
      userId: 'u2',
      type: 'TASK_ASSIGNED',
      title: 'Task reassigned to you',
      metadata: { taskId: 't1', previousAssigneeId: 'u1' },
    });
    expect(
      toNotification(
        {
          type: 'deal.assigned',
          dealId: 'd1',
          ownerId: 'u3',
          previousOwnerId: null,
          actorId: 'a',
        },
        names,
      )?.userId,
    ).toBe('u3');
  });

  it('addresses stage changes to the deal owner', () => {
    expect(
      toNotification(
        {
          type: 'deal.stage_changed',
          dealId: 'd1',
          ownerId: 'u1',
          previousStage: DealStage.PROPOSAL,
          newStage: DealStage.WON,
          actorId: 'a',
        },
        names,
      ),
    ).toMatchObject({
      userId: 'u1',
      type: 'DEAL_STAGE_CHANGED',
      message: 'Deal "Acme renewal" moved from PROPOSAL to WON.',
    });
  });

  it('never notifies users about their own actions', () => {
    expect(
      toNotification(
        {
          type: 'lead.assigned',
          leadId: 'l1',
          assigneeId: 'u1',
          previousAssigneeId: null,
          actorId: 'u1',
        },
        names,
      ),
    ).toBeNull();
    expect(
      toNotification(
        {
          type: 'deal.stage_changed',
          dealId: 'd1',
          ownerId: 'u1',
          previousStage: DealStage.PROPOSAL,
          newStage: DealStage.WON,
          actorId: 'u1',
        },
        names,
      ),
    ).toBeNull();
  });
});
