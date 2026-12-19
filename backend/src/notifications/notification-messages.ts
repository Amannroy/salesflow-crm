import type { CrmEvent } from '../events/crm-events';
import type { Prisma } from '../generated/prisma/client';

/** Human-readable stage for message text, e.g. NEGOTIATION -> Negotiation. Metadata keeps the enum. */
const stageLabel = (stage: string): string =>
  stage.charAt(0) + stage.slice(1).toLowerCase();

export const NotificationType = {
  LeadAssigned: 'LEAD_ASSIGNED',
  DealAssigned: 'DEAL_ASSIGNED',
  DealStageChanged: 'DEAL_STAGE_CHANGED',
  TaskAssigned: 'TASK_ASSIGNED',
} as const;

export interface RecordNames {
  leads: Map<string, string>;
  deals: Map<string, string>;
  tasks: Map<string, string>;
}

/**
 * Turns a domain event into the notification for the affected user.
 * - Assignments notify the new assignee/owner.
 * - Stage changes notify the deal owner.
 * Nobody is notified about their own action (e.g. a rep creating a lead
 * assigned to themselves).
 */
export function toNotification(
  event: CrmEvent,
  names: RecordNames,
): Prisma.NotificationCreateManyInput | null {
  const quoted = (name: string | undefined) => `"${name ?? 'Untitled'}"`;
  switch (event.type) {
    case 'lead.assigned':
      if (event.assigneeId === event.actorId) return null;
      return {
        userId: event.assigneeId,
        type: NotificationType.LeadAssigned,
        title: event.previousAssigneeId
          ? 'Lead reassigned to you'
          : 'New lead assigned to you',
        message: `Lead ${quoted(names.leads.get(event.leadId))} was assigned to you.`,
        metadata: {
          leadId: event.leadId,
          actorId: event.actorId,
          previousAssigneeId: event.previousAssigneeId,
        },
      };
    case 'deal.assigned':
      if (event.ownerId === event.actorId) return null;
      return {
        userId: event.ownerId,
        type: NotificationType.DealAssigned,
        title: event.previousOwnerId
          ? 'Deal reassigned to you'
          : 'New deal assigned to you',
        message: `Deal ${quoted(names.deals.get(event.dealId))} is now owned by you.`,
        metadata: {
          dealId: event.dealId,
          actorId: event.actorId,
          previousOwnerId: event.previousOwnerId,
        },
      };
    case 'deal.stage_changed':
      if (event.ownerId === event.actorId) return null;
      return {
        userId: event.ownerId,
        type: NotificationType.DealStageChanged,
        title: 'Deal stage changed',
        message: `Deal ${quoted(names.deals.get(event.dealId))} moved from ${stageLabel(event.previousStage)} to ${stageLabel(event.newStage)}.`,
        metadata: {
          dealId: event.dealId,
          actorId: event.actorId,
          previousStage: event.previousStage,
          newStage: event.newStage,
        },
      };
    case 'task.assigned':
      if (event.assigneeId === event.actorId) return null;
      return {
        userId: event.assigneeId,
        type: NotificationType.TaskAssigned,
        title: event.previousAssigneeId
          ? 'Task reassigned to you'
          : 'New task assigned to you',
        message: `Task ${quoted(names.tasks.get(event.taskId))} was assigned to you.`,
        metadata: {
          taskId: event.taskId,
          actorId: event.actorId,
          previousAssigneeId: event.previousAssigneeId,
        },
      };
  }
}
