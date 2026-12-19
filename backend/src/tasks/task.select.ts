import { type Prisma, TaskStatus } from '../generated/prisma/client';
import { salesRepSelect } from '../users/user.select';

export const taskSelect = {
  id: true,
  title: true,
  description: true,
  dueDate: true,
  priority: true,
  status: true,
  assigneeId: true,
  leadId: true,
  dealId: true,
  createdAt: true,
  updatedAt: true,
  assignee: { select: salesRepSelect },
  lead: { select: { id: true, name: true } },
  deal: { select: { id: true, name: true } },
} as const satisfies Prisma.TaskSelect;

type TaskRow = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;

/** Completed tasks are never overdue. */
export const isOverdue = (
  task: { dueDate: Date; status: TaskStatus },
  now = new Date(),
): boolean => task.status !== TaskStatus.COMPLETED && task.dueDate < now;

export const toTaskResponse = (task: TaskRow, now = new Date()) => ({
  ...task,
  isOverdue: isOverdue(task, now),
});
export type TaskResponse = ReturnType<typeof toTaskResponse>;
