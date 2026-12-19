import { BadRequestException } from '@nestjs/common';
import type { Tx } from '../common/access';
import type { CrmEvent } from '../events/crm-events';
import { TaskStatus, UserRole } from '../generated/prisma/client';

/**
 * Task authorization policy (see README "Business rules"):
 *
 * 1. A task's assignee is an ADMIN or the current owner of the linked record
 *    (the lead's assigned rep, or the deal's owner).
 * 2. A SALES_REP sees a task only while it is assigned to them AND they still
 *    own the linked record, so a task never reveals a lead or deal they
 *    cannot access.
 * 3. When a lead or deal changes owner, its open tasks (PENDING /
 *    IN_PROGRESS) held by a SALES_REP move to the new owner in the same
 *    transaction. When a lead is unassigned (ADMIN only), they move to that
 *    ADMIN, so no open task is left with a rep who lost access. Tasks held
 *    by an ADMIN stay put. Completed tasks keep their assignee as history;
 *    they stay visible to ADMIN. Nothing is deleted.
 */

export type TaskLink =
  { leadId: string; dealId: null } | { leadId: null; dealId: string };

/** Rule 1: rejects an assignee who cannot access the linked record. */
export async function assertAssigneeCanAccessLink(
  tx: Tx,
  assigneeId: string,
  link: TaskLink,
): Promise<void> {
  const assignee = await tx.user.findUnique({
    where: { id: assigneeId },
    select: { role: true },
  });
  if (assignee?.role === UserRole.ADMIN) return;

  const owns =
    link.leadId !== null
      ? (await tx.lead.count({
          where: { id: link.leadId, assignedUserId: assigneeId },
        })) > 0
      : (await tx.deal.count({
          where: { id: link.dealId, ownerId: assigneeId },
        })) > 0;
  if (!owns) {
    throw new BadRequestException(
      `The task assignee must be the ${link.leadId !== null ? "lead's assigned sales rep" : "deal's owner"} or an ADMIN`,
    );
  }
}

/** Rule 3: moves open rep-held tasks with their parent record. Returns the events to publish. */
export async function moveOpenTasks(
  tx: Tx,
  parent: { leadId: string } | { dealId: string },
  fromUserId: string | null,
  toUserId: string | null,
  actorId: string,
): Promise<CrmEvent[]> {
  if (fromUserId === toUserId) return [];
  // Unassigning a lead hands its open rep tasks to the acting ADMIN.
  const target = toUserId ?? actorId;
  const where = {
    ...parent,
    status: { not: TaskStatus.COMPLETED },
    assigneeId: { not: target },
    assignee: { role: UserRole.SALES_REP },
  };
  const tasks = await tx.task.findMany({
    where,
    select: { id: true, assigneeId: true },
  });
  if (tasks.length === 0) return [];
  await tx.task.updateMany({
    where: { id: { in: tasks.map((task) => task.id) } },
    data: { assigneeId: target },
  });
  return tasks.map((task) => ({
    type: 'task.assigned' as const,
    taskId: task.id,
    assigneeId: target,
    previousAssigneeId: task.assigneeId,
    actorId,
  }));
}
