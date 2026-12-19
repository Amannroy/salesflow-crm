import { LeadStatus } from '../generated/prisma/client';

/** Statuses a client may set directly. CONVERTED is only set by lead conversion. */
export const EDITABLE_LEAD_STATUSES = [
  LeadStatus.NEW,
  LeadStatus.CONTACTED,
  LeadStatus.QUALIFIED,
  LeadStatus.LOST,
] as const;
export type EditableLeadStatus = (typeof EDITABLE_LEAD_STATUSES)[number];

/** Allowed manual status changes. CONVERTED is terminal: the lead has a deal. */
const TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  NEW: [LeadStatus.CONTACTED, LeadStatus.QUALIFIED, LeadStatus.LOST],
  CONTACTED: [LeadStatus.QUALIFIED, LeadStatus.LOST],
  QUALIFIED: [LeadStatus.CONTACTED, LeadStatus.LOST],
  LOST: [LeadStatus.NEW, LeadStatus.CONTACTED],
  CONVERTED: [],
};

export const canTransitionLead = (from: LeadStatus, to: LeadStatus): boolean =>
  from === to || TRANSITIONS[from].includes(to);
