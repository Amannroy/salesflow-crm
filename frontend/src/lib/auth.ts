"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useSyncExternalStore } from "react";
import { api } from "./api";
import { queryKeys } from "./query-keys";
import { sessionStore, type Session } from "./session";
import type { User } from "./types";

/** The session as seen by React: undefined while unknown (server render). */
export function useSession(): Session | null | undefined {
  return useSyncExternalStore(
    sessionStore.subscribe,
    sessionStore.getSnapshot,
    sessionStore.getServerSnapshot,
  );
}

/** GET /auth/me for the current session; also how a stored session is re-validated. */
export function useMe() {
  const session = useSession();
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: api.auth.me,
    enabled: Boolean(session),
    staleTime: 60_000,
    retry: false,
  });
}

/** Signs in and resets every cached query so no data from another user survives. */
export function useLogin() {
  const queryClient = useQueryClient();
  return useCallback(
    async (email: string, password: string) => {
      const result = await api.auth.login(email, password);
      queryClient.clear();
      sessionStore.start(result.accessToken, result.expiresIn);
      queryClient.setQueryData(queryKeys.me, result.user);
      return result.user;
    },
    [queryClient],
  );
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    sessionStore.end("logout");
    queryClient.clear();
  }, [queryClient]);
}

/** The signed-in user. Only available inside the authenticated app shell. */
export const CurrentUserContext = createContext<User | null>(null);

export function useCurrentUser(): User {
  const user = useContext(CurrentUserContext);
  if (!user) throw new Error("useCurrentUser must be used inside AuthGate");
  return user;
}

export const isAdmin = (user: Pick<User, "role">) => user.role === "ADMIN";
