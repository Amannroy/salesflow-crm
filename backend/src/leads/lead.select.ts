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
  deal: { select: { id: true } },
} as const satisfies Prisma.LeadSelect;

type LeadRow = Prisma.LeadGetPayload<{ select: typeof leadSelect }>;

export const toLeadResponse = ({ deal, ...lead }: LeadRow) => ({
  ...lead,
  convertedDealId: deal?.id ?? null,
});
export type LeadResponse = ReturnType<typeof toLeadResponse>;
