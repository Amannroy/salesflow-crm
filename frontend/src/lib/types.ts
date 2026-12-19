/**
 * Types mirroring the backend response DTOs (backend/src/** /dto). Dates come
 * over the wire as ISO strings; money as decimal strings such as "1250.50".
 */

export type Role = "ADMIN" | "SALES_REP";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
}

/** Safe user summary embedded in records and returned by /users/sales-reps. */
export interface UserSummary {
  id: string;
  name: string;
  email: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: "Bearer";
  /** Lifetime in seconds. */
  expiresIn: number;
  user: User;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export type SortOrder = "asc" | "desc";

// ---- Leads ---------------------------------------------------------------

export const LEAD_STATUSES = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "CONVERTED",
  "LOST",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
/** Statuses a client may set; CONVERTED is set only by lead conversion. */
export type EditableLeadStatus = Exclude<LeadStatus, "CONVERTED">;

export interface Lead {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  source: string;
  status: LeadStatus;
  assignedUserId: string | null;
  assignedUser: UserSummary | null;
  /** Null when not converted, or when the deal belongs to someone else. */
  convertedDealId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type LeadSortField = "createdAt" | "updatedAt" | "name" | "company" | "status";

export interface LeadInput {
  name: string;
  email: string;
  phone: string;
  company: string;
  source: string;
  status?: EditableLeadStatus;
  assignedUserId?: string | null;
}

// ---- Deals ---------------------------------------------------------------

export const DEAL_STAGES = [
  "PROSPECTING",
  "PROPOSAL",
  "NEGOTIATION",
  "WON",
  "LOST",
] as const;
export type DealStage = (typeof DEAL_STAGES)[number];

export interface Deal {
  id: string;
  name: string;
  /** Exact decimal string, e.g. "125000.50". */
  value: string;
  stage: DealStage;
  /** Calendar date, YYYY-MM-DD (no time zone). */
  expectedClosingDate: string;
  ownerId: string;
  owner: UserSummary;
  leadId: string | null;
  lead: { id: string; name: string; company: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface DealStageHistory {
  id: string;
  previousStage: DealStage;
  newStage: DealStage;
  changedBy: { id: string; name: string };
  createdAt: string;
}

export type DealSortField =
  | "createdAt"
  | "updatedAt"
  | "name"
  | "value"
  | "expectedClosingDate"
  | "stage";

export interface DealInput {
  name: string;
  value: string;
  expectedClosingDate: string;
  stage?: DealStage;
  ownerId?: string;
}

export type ConvertLeadInput = Omit<DealInput, "name"> & { name?: string };

// ---- Tasks ---------------------------------------------------------------

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface Task {
  id: string;
  title: string;
  description: string | null;
  /** ISO date-time in UTC. */
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  /** Computed by the API: past due and not completed. */
  isOverdue: boolean;
  assigneeId: string;
  assignee: UserSummary;
  leadId: string | null;
  lead: { id: string; name: string } | null;
  dealId: string | null;
  deal: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export type TaskSortField =
  | "dueDate"
  | "createdAt"
  | "updatedAt"
  | "priority"
  | "status"
  | "title";

export interface TaskInput {
  title: string;
  description?: string | null;
  dueDate: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  assigneeId?: string;
  leadId?: string;
  dealId?: string;
}

// ---- Notifications -------------------------------------------------------

export type NotificationType =
  | "LEAD_ASSIGNED"
  | "DEAL_ASSIGNED"
  | "DEAL_STAGE_CHANGED"
  | "TASK_ASSIGNED";

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

// ---- Dashboard -----------------------------------------------------------

export interface DashboardSummary {
  scope: "ORGANIZATION" | "OWN_RECORDS";
  generatedAt: string;
  leads: { total: number; byStatus: Record<LeadStatus, number> };
  deals: {
    total: number;
    active: number;
    won: number;
    lost: number;
    activePipelineValue: string;
    wonValue: string;
    byStage: Record<DealStage, { count: number; value: string }>;
  };
  tasks: {
    total: number;
    pending: number;
    inProgress: number;
    completed: number;
    overdue: number;
    upcoming: number;
    upcomingWindowDays: number;
  };
}
