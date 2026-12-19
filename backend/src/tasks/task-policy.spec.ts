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
    it('does nothing without a real change of owner', async () => {
      for (const [from, to] of [
        [null, 'b'],
        ['a', null],
        ['a', 'a'],
      ] as const) {
        await expect(
          moveOpenTasks(asTx, { leadId: 'l' }, from, to, 'x'),
        ).resolves.toEqual([]);
      }
      expect(tx.task.findMany).not.toHaveBeenCalled();
    });

    it("moves only the previous owner's open tasks and reports each one", async () => {
      tx.task.findMany.mockResolvedValue([{ id: 't1' }, { id: 't2' }]);
      const events = await moveOpenTasks(
        asTx,
        { dealId: 'd' },
        'a',
        'b',
        'admin',
      );
      const where = {
        dealId: 'd',
        assigneeId: 'a',
        status: { not: TaskStatus.COMPLETED },
      };
      expect(tx.task.updateMany).toHaveBeenCalledWith({
        where,
        data: { assigneeId: 'b' },
      });
      expect(events).toEqual(
        ['t1', 't2'].map((taskId) => ({
          type: 'task.assigned',
          taskId,
          assigneeId: 'b',
          previousAssigneeId: 'a',
          actorId: 'admin',
        })),
      );
    });
  });
});
