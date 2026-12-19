import { request } from "./api-client";
import type {
  AppNotification,
  ConvertLeadInput,
  DashboardSummary,
  Deal,
  DealInput,
  DealSortField,
  DealStage,
  DealStageHistory,
  Lead,
  LeadInput,
  LeadSortField,
  LeadStatus,
  LoginResponse,
  Page,
  SortOrder,
  Task,
  TaskInput,
  TaskPriority,
  TaskSortField,
  TaskStatus,
  User,
  UserSummary,
} from "./types";

/** Typed wrappers for every endpoint the frontend uses. */

interface PageQuery {
  page?: number;
  limit?: number;
  sortOrder?: SortOrder;
}

export interface LeadListQuery extends PageQuery {
  search?: string;
  status?: LeadStatus;
  assignedUserId?: string;
  unassigned?: boolean;
  sortBy?: LeadSortField;
}

export interface DealListQuery extends PageQuery {
  search?: string;
  stage?: DealStage;
  ownerId?: string;
  minValue?: string;
  maxValue?: string;
  closingFrom?: string;
  closingTo?: string;
  sortBy?: DealSortField;
}

export interface TaskListQuery extends PageQuery {
  search?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigneeId?: string;
  leadId?: string;
  dealId?: string;
  due?: "overdue" | "upcoming";
  sortBy?: TaskSortField;
}

export const api = {
  auth: {
    login: (email: string, password: string) =>
      request<LoginResponse>("/auth/login", {
        method: "POST",
        body: { email, password },
        auth: false,
      }),
    register: (name: string, email: string, password: string) =>
      request<User>("/auth/register", {
        method: "POST",
        body: { name, email, password },
        auth: false,
      }),
    me: () => request<User>("/auth/me"),
  },

  users: {
    salesReps: () => request<UserSummary[]>("/users/sales-reps"),
  },

  dashboard: {
    summary: () => request<DashboardSummary>("/dashboard/summary"),
  },

  leads: {
    list: (query: LeadListQuery) =>
      request<Page<Lead>>("/leads", { query: { ...query } }),
    get: (id: string) => request<Lead>(`/leads/${id}`),
    create: (input: LeadInput) =>
      request<Lead>("/leads", { method: "POST", body: input }),
    update: (id: string, input: Partial<LeadInput>) =>
      request<Lead>(`/leads/${id}`, { method: "PATCH", body: input }),
    remove: (id: string) =>
      request<void>(`/leads/${id}`, { method: "DELETE" }),
    convert: (id: string, input: ConvertLeadInput) =>
      request<Deal>(`/leads/${id}/convert`, { method: "POST", body: input }),
  },

  deals: {
    list: (query: DealListQuery) =>
      request<Page<Deal>>("/deals", { query: { ...query } }),
    get: (id: string) => request<Deal>(`/deals/${id}`),
    history: (id: string) =>
      request<DealStageHistory[]>(`/deals/${id}/stage-history`),
    create: (input: DealInput) =>
      request<Deal>("/deals", { method: "POST", body: input }),
    update: (id: string, input: Partial<DealInput>) =>
      request<Deal>(`/deals/${id}`, { method: "PATCH", body: input }),
    remove: (id: string) =>
      request<void>(`/deals/${id}`, { method: "DELETE" }),
  },

  tasks: {
    list: (query: TaskListQuery) =>
      request<Page<Task>>("/tasks", { query: { ...query } }),
    create: (input: TaskInput) =>
      request<Task>("/tasks", { method: "POST", body: input }),
    update: (id: string, input: Partial<TaskInput>) =>
      request<Task>(`/tasks/${id}`, { method: "PATCH", body: input }),
    remove: (id: string) =>
      request<void>(`/tasks/${id}`, { method: "DELETE" }),
  },

  notifications: {
    list: (query: PageQuery & { isRead?: boolean }) =>
      request<Page<AppNotification>>("/notifications", { query: { ...query } }),
    unreadCount: () =>
      request<{ unread: number }>("/notifications/unread-count"),
    markRead: (id: string) =>
      request<AppNotification>(`/notifications/${id}/read`, {
        method: "PATCH",
      }),
    markAllRead: () =>
      request<{ updated: number }>("/notifications/read-all", {
        method: "PATCH",
      }),
  },
};
