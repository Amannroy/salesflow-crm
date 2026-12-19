import { BadRequestException } from '@nestjs/common';
import type { Tx } from '../common/access';
import { TaskStatus, UserRole } from '../generated/prisma/client';
import { assertAssigneeCanAccessLink, moveOpenTasks } from './task-policy';

describe('task policy', () => {
  const tx = {
    user: { findUnique: jest.fn() },
    lead: { count: jest.fn() },
    deal: { count: jest.fn() },
    task: { findMany: jest.fn(), updateMany: jest.fn() },
  };
  const asTx = tx as unknown as Tx;
  beforeEach(() => jest.resetAllMocks());

  describe('assertAssigneeCanAccessLink', () => {
    it('always allows an ADMIN assignee', async () => {
      tx.user.findUnique.mockResolvedValue({ role: UserRole.ADMIN });
      await expect(
        assertAssigneeCanAccessLink(asTx, 'a', { leadId: 'l', dealId: null }),
      ).resolves.toBeUndefined();
      expect(tx.lead.count).not.toHaveBeenCalled();
    });

    it('requires a SALES_REP to own the linked lead or deal', async () => {
      tx.user.findUnique.mockResolvedValue({ role: UserRole.SALES_REP });
      tx.lead.count.mockResolvedValueOnce(1);
      await expect(
        assertAssigneeCanAccessLink(asTx, 'r', { leadId: 'l', dealId: null }),
      ).resolves.toBeUndefined();
      expect(tx.lead.count).toHaveBeenCalledWith({
        where: { id: 'l', assignedUserId: 'r' },
      });

      tx.deal.count.mockResolvedValueOnce(0);
      await expect(
        assertAssigneeCanAccessLink(asTx, 'r', { leadId: null, dealId: 'd' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('moveOpenTasks', () => {
    const repTasks = (target: string) => ({
      status: { not: TaskStatus.COMPLETED },
      assigneeId: { not: target },
      assignee: { role: UserRole.SALES_REP },
    });

    it('does nothing when the owner does not change', async () => {
      await expect(
        moveOpenTasks(asTx, { leadId: 'l' }, 'a', 'a', 'x'),
      ).resolves.toEqual([]);
      expect(tx.task.findMany).not.toHaveBeenCalled();
    });

    it('moves open rep-held tasks to the new owner and reports each one', async () => {
      tx.task.findMany.mockResolvedValue([
        { id: 't1', assigneeId: 'a' },
        { id: 't2', assigneeId: 'c' },
      ]);
      const events = await moveOpenTasks(
        asTx,
        { dealId: 'd' },
        'a',
        'b',
        'admin',
      );
      expect(tx.task.findMany).toHaveBeenCalledWith({
        where: { dealId: 'd', ...repTasks('b') },
        select: { id: true, assigneeId: true },
      });
      expect(tx.task.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['t1', 't2'] } },
        data: { assigneeId: 'b' },
      });
      expect(events).toEqual([
        {
          type: 'task.assigned',
          taskId: 't1',
          assigneeId: 'b',
          previousAssigneeId: 'a',
          actorId: 'admin',
        },
        {
          type: 'task.assigned',
          taskId: 't2',
          assigneeId: 'b',
          previousAssigneeId: 'c',
          actorId: 'admin',
        },
      ]);
    });

    it('hands open rep tasks to the acting admin when a lead is unassigned', async () => {
      tx.task.findMany.mockResolvedValue([{ id: 't1', assigneeId: 'a' }]);
      const events = await moveOpenTasks(
        asTx,
        { leadId: 'l' },
        'a',
        null,
        'admin',
      );
      expect(tx.task.findMany).toHaveBeenCalledWith({
        where: { leadId: 'l', ...repTasks('admin') },
        select: { id: true, assigneeId: true },
      });
      expect(events).toEqual([
        expect.objectContaining({ taskId: 't1', assigneeId: 'admin' }),
      ]);
    });

    it('writes nothing when no open rep task needs to move', async () => {
      tx.task.findMany.mockResolvedValue([]);
      await expect(
        moveOpenTasks(asTx, { leadId: 'l' }, null, 'b', 'admin'),
      ).resolves.toEqual([]);
      expect(tx.task.updateMany).not.toHaveBeenCalled();
    });
  });
});
