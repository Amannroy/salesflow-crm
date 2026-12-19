import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { isAdmin } from '../common/access';
import type { Prisma } from '../generated/prisma/client';
import { salesRepSelect } from '../users/user.select';

export const leadSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  company: true,
  source: true,
  status: true,
  assignedUserId: true,
  createdAt: true,
  updatedAt: true,
  assignedUser: { select: salesRepSelect },
  deal: { select: { id: true, ownerId: true } },
} as const satisfies Prisma.LeadSelect;

type LeadRow = Prisma.LeadGetPayload<{ select: typeof leadSelect }>;

/**
 * Linked-record policy: a SALES_REP only sees the converted deal's id if they
 * own that deal (the deal may have been reassigned to someone else).
 */
export const toLeadResponse = (
  { deal, ...lead }: LeadRow,
  user: AuthenticatedUser,
) => ({
  ...lead,
  convertedDealId:
    deal && (isAdmin(user) || deal.ownerId === user.id) ? deal.id : null,
});
export type LeadResponse = ReturnType<typeof toLeadResponse>;
