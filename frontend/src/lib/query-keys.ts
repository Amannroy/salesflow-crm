import type { QueryClient } from "@tanstack/react-query";

/**
 * Query keys are prefixes: invalidating ["leads"] refreshes every lead list
 * and detail query.
 */
export const queryKeys = {
  me: ["me"] as const,
  salesReps: ["sales-reps"] as const,
  dashboard: ["dashboard"] as const,
  leads: ["leads"] as const,
  deals: ["deals"] as const,
  tasks: ["tasks"] as const,
  notifications: ["notifications"] as const,
};

const CRM_KEYS = [queryKeys.leads, queryKeys.deals, queryKeys.tasks, queryKeys.dashboard];

/**
 * CRM records affect each other (a conversion changes a lead and creates a
 * deal, reassigning a lead moves its open tasks, everything feeds the
 * dashboard), so any CRM change refreshes all CRM queries. They are small,
 * paginated requests, and this keeps every screen consistent.
 *
 * In-flight requests are cancelled first. A request that left before the
 * change committed (for example a search typed just before a delete) would
 * otherwise be reused by the refetch, because TanStack Query does not
 * restart the first fetch of a query that has no data yet, and its stale
 * result would stay on screen.
 */
export async function invalidateCrm(queryClient: QueryClient) {
  await Promise.all(CRM_KEYS.map((queryKey) => queryClient.cancelQueries({ queryKey })));
  await Promise.all(CRM_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}
