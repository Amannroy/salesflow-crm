import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import type { DealStage } from '../generated/prisma/client';

/**
 * Domain events published after a transaction commits. Phase 4
 * (notifications + Socket.IO) subscribes here; the business modules do not
 * need to know who listens.
 */
export type CrmEvent =
  | {
      type: 'lead.assigned';
      leadId: string;
      assigneeId: string;
      previousAssigneeId: string | null;
      actorId: string;
    }
  | {
      type: 'deal.assigned';
      dealId: string;
      ownerId: string;
      previousOwnerId: string | null;
      actorId: string;
    }
  | {
      type: 'deal.stage_changed';
      dealId: string;
      ownerId: string;
      previousStage: DealStage;
      newStage: DealStage;
      actorId: string;
    }
  | {
      type: 'task.assigned';
      taskId: string;
      assigneeId: string;
      previousAssigneeId: string | null;
      actorId: string;
    };

type Listener = (event: CrmEvent) => void | Promise<void>;

@Injectable()
export class CrmEventsService {
  private readonly logger = new Logger(CrmEventsService.name);
  private readonly emitter = new EventEmitter();

  /** Call only after the change is committed. Listener failures never fail the request. */
  publish(events: CrmEvent[]): void {
    for (const event of events) this.emitter.emit('event', event);
  }

  /** Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void {
    const safe = (event: CrmEvent) => {
      Promise.resolve()
        .then(() => listener(event))
        .catch((error: unknown) =>
          this.logger.error(
            `CRM event listener failed for ${event.type}`,
            error,
          ),
        );
    };
    this.emitter.on('event', safe);
    return () => this.emitter.off('event', safe);
  }
}
