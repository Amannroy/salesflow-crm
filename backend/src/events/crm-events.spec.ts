import { Logger } from '@nestjs/common';
import { CrmEvent, CrmEventsService } from './crm-events';

const event: CrmEvent = {
  type: 'task.assigned',
  taskId: 't',
  assigneeId: 'a',
  previousAssigneeId: null,
  actorId: 'x',
};
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('CrmEventsService', () => {
  it('delivers events to subscribers until they unsubscribe', async () => {
    const service = new CrmEventsService();
    const received: CrmEvent[] = [];
    const unsubscribe = service.subscribe((e) => {
      received.push(e);
    });
    service.publish([event]);
    await flush();
    unsubscribe();
    service.publish([event]);
    await flush();
    expect(received).toEqual([event]);
  });

  it('isolates failing listeners from the publisher and other listeners', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const service = new CrmEventsService();
    const ok = jest.fn();
    service.subscribe(() => {
      throw new Error('boom');
    });
    service.subscribe(ok);
    expect(() => service.publish([event])).not.toThrow();
    await flush();
    expect(ok).toHaveBeenCalledWith(event);
  });
});
