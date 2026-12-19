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

/**
 * CRM records affect each other (a conversion changes a lead and creates a
 * deal, reassigning a lead moves its open tasks, everything feeds the
 * dashboard), so any CRM change refreshes all CRM queries. They are small,
 * paginated requests, and this keeps every screen consistent.
 */
export function invalidateCrm(queryClient: QueryClient) {
  return Promise.all(
    [queryKeys.leads, queryKeys.deals, queryKeys.tasks, queryKeys.dashboard].map(
      (queryKey) => queryClient.invalidateQueries({ queryKey }),
    ),
  );
}
