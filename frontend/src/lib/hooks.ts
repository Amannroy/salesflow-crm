"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "./api";
import { isAdmin, useCurrentUser } from "./auth";
import { queryKeys } from "./query-keys";
import type { UserSummary } from "./types";

/** `value`, updated only after it has stopped changing for `delay` ms. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * People an admin can assign records to: themselves plus every sales rep.
 * Sales reps never load this list (the endpoint is ADMIN-only).
 */
export function useAssignableUsers(): UserSummary[] {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const { data } = useQuery({
    queryKey: queryKeys.salesReps,
    queryFn: api.users.salesReps,
    enabled: admin,
    staleTime: 5 * 60_000,
  });
  if (!admin) return [];
  return [{ id: user.id, name: `${user.name} (you)`, email: user.email }, ...(data ?? [])];
}
