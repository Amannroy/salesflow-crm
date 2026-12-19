import { Logger } from '@nestjs/common';
import type { CrmEvent, CrmEventsService } from '../events/crm-events';
import type { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

const event: CrmEvent = {
  type: 'lead.assigned',
  leadId: 'l1',
  assigneeId: 'u1',
  previousAssigneeId: null,
  actorId: 'admin',
};
const stored = { id: 'n1', userId: 'u1' };
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('NotificationsService.transaction', () => {
  const tx = {
    lead: {
      findMany: jest.fn().mockResolvedValue([{ id: 'l1', name: 'Rahul' }]),
    },
    notification: {
      createManyAndReturn: jest.fn().mockResolvedValue([stored]),
    },
  };
  let commit: 'ok' | 'fail';
  const prisma = {
    $transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => {
      const result = await fn(tx);
      if (commit === 'fail') throw new Error('commit failed');
      return result;
    }),
  } as unknown as PrismaService;
  const publish = jest.fn();
  const events = { publish } as unknown as CrmEventsService;
  let service: NotificationsService;
  let pushed: unknown[];

  beforeEach(() => {
    jest.clearAllMocks();
    commit = 'ok';
    service = new NotificationsService(prisma, events);
    pushed = [];
    service.onCreated((n) => {
      pushed.push(n);
    });
  });

  it('records notifications inside the transaction and publishes them after commit', async () => {
    const result = await service.transaction((_tx, emit) => {
      emit(event);
      expect(pushed).toEqual([]); // nothing leaves before commit
      return Promise.resolve('done');
    });
    await flush();
    expect(result).toBe('done');
    expect(tx.notification.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({ userId: 'u1', type: 'LEAD_ASSIGNED' }),
        ],
      }),
    );
    expect(publish).toHaveBeenCalledWith([event]);
    expect(pushed).toEqual([stored]);
  });

  it('publishes nothing when the transaction fails', async () => {
    commit = 'fail';
    await expect(
      service.transaction((_tx, emit) => {
        emit(event);
        return Promise.resolve('done');
      }),
    ).rejects.toThrow('commit failed');
    await flush();
    expect(publish).not.toHaveBeenCalled();
    expect(pushed).toEqual([]);
  });

  it('skips the insert when no event needs a notification', async () => {
    await service.run(() =>
      Promise.resolve({ events: [{ ...event, actorId: 'u1' }] }),
    );
    expect(tx.notification.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('isolates failing listeners (e.g. socket delivery) from the caller', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    service.onCreated(() => {
      throw new Error('socket down');
    });
    await expect(
      service.run(() => Promise.resolve({ events: [event] })),
    ).resolves.toBeDefined();
    await flush();
    expect(pushed).toEqual([stored]);
  });
});
