import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { isAdmin } from '../common/access';
import { formatDateOnly } from '../common/validation';
import type { Prisma } from '../generated/prisma/client';
import { salesRepSelect } from '../users/user.select';

export const dealSelect = {
  id: true,
  name: true,
  value: true,
  stage: true,
  expectedClosingDate: true,
  ownerId: true,
  leadId: true,
  createdAt: true,
  updatedAt: true,
  owner: { select: salesRepSelect },
  lead: {
    select: { id: true, name: true, company: true, assignedUserId: true },
  },
} as const satisfies Prisma.DealSelect;

type DealRow = Prisma.DealGetPayload<{ select: typeof dealSelect }>;

/**
 * Money leaves the API as an exact 2-decimal string, never a float.
 * Linked-record policy: a SALES_REP only sees the source lead (id, name,
 * company) while that lead is assigned to them.
 */
export const toDealResponse = (
  { lead, leadId, ...deal }: DealRow,
  user: AuthenticatedUser,
) => {
  const visibleLead =
    lead && (isAdmin(user) || lead.assignedUserId === user.id)
      ? { id: lead.id, name: lead.name, company: lead.company }
      : null;
  return {
    ...deal,
    value: deal.value.toFixed(2),
    expectedClosingDate: formatDateOnly(deal.expectedClosingDate),
    leadId: visibleLead ? leadId : null,
    lead: visibleLead,
  };
};
export type DealResponse = ReturnType<typeof toDealResponse>;
