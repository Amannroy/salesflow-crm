import type { Prisma } from '../generated/prisma/client';

export const notificationSelect = {
  id: true,
  userId: true,
  type: true,
  title: true,
  message: true,
  metadata: true,
  isRead: true,
  readAt: true,
  createdAt: true,
} as const satisfies Prisma.NotificationSelect;

export type NotificationResponse = Prisma.NotificationGetPayload<{
  select: typeof notificationSelect;
}>;
