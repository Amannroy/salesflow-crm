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
  lead: { select: { id: true, name: true, company: true } },
} as const satisfies Prisma.DealSelect;

type DealRow = Prisma.DealGetPayload<{ select: typeof dealSelect }>;

/** Money leaves the API as an exact 2-decimal string, never a float. */
export const toDealResponse = (deal: DealRow) => ({
  ...deal,
  value: deal.value.toFixed(2),
  expectedClosingDate: formatDateOnly(deal.expectedClosingDate),
});
export type DealResponse = ReturnType<typeof toDealResponse>;
