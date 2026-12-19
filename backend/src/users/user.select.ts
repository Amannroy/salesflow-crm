import type { Prisma } from '../generated/prisma/client';

/**
 * The only user fields that may leave the API. Every query that returns a
 * user to a client must use this select, so passwordHash can never leak by
 * accident (it is simply never read from the database).
 */
export const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserSelect;

export type SafeUser = Prisma.UserGetPayload<{
  select: typeof safeUserSelect;
}>;

/** Minimal fields needed to assign leads, deals and tasks to a sales rep. */
export const salesRepSelect = {
  id: true,
  name: true,
  email: true,
} as const satisfies Prisma.UserSelect;

export type SalesRep = Prisma.UserGetPayload<{
  select: typeof salesRepSelect;
}>;
