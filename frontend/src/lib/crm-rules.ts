import type { EditableLeadStatus, LeadStatus } from "./types";

/**
 * Mirrors backend/src/leads/lead-status.ts so the UI only offers status
 * changes the API accepts. The API remains the authority and re-checks them.
 */
const LEAD_TRANSITIONS: Record<LeadStatus, readonly EditableLeadStatus[]> = {
  NEW: ["CONTACTED", "QUALIFIED", "LOST"],
  CONTACTED: ["QUALIFIED", "LOST"],
  QUALIFIED: ["CONTACTED", "LOST"],
  LOST: ["NEW", "CONTACTED"],
  CONVERTED: [],
};

export const EDITABLE_LEAD_STATUSES: readonly EditableLeadStatus[] = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "LOST",
];

/** The current status (if editable) plus every status it may move to. */
export function leadStatusOptions(current: LeadStatus): EditableLeadStatus[] {
  const options = LEAD_TRANSITIONS[current];
  return current === "CONVERTED" ? [] : [current as EditableLeadStatus, ...options];
}
