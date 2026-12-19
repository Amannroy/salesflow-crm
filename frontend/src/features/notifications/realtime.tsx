"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { io } from "socket.io-client";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useCurrentUser, useSession } from "@/lib/auth";
import { SOCKET_URL } from "@/lib/config";
import { invalidateCrm, queryKeys } from "@/lib/query-keys";
import { sessionStore } from "@/lib/session";
import type { AppNotification } from "@/lib/types";
import { notificationHref } from "./links";

export type RealtimeStatus = "connecting" | "connected" | "offline";

const RealtimeStatusContext = createContext<RealtimeStatus>("connecting");
export const useRealtimeStatus = () => useContext(RealtimeStatusContext);

/**
 * One Socket.IO connection per signed-in tab, owned by the app shell.
 *
 * - Authenticates with the bearer token in the handshake `auth` payload.
 * - Is recreated when the token or user changes and closed on logout/unmount,
 *   so one user's notifications never reach another user's session.
 * - On every (re)connect, refetches notifications over REST, which picks up
 *   anything missed while offline; the socket itself never replays history.
 * - Ignores an event it has already shown (by notification id).
 * - `session_expired` from the server ends the session (token lifetime over).
 */
export function RealtimeNotifications({ children }: { children: ReactNode }) {
  const session = useSession();
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const token = session?.token;

  useEffect(() => {
    if (!token) return;
    const seen = new Set<string>();
    const socket = io(`${SOCKET_URL}/notifications`, {
      auth: { token },
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 10_000,
    });

    const syncNotifications = () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications });

    socket.on("connect", () => {
      setStatus("connected");
      void syncNotifications();
    });
    socket.on("disconnect", () => setStatus("offline"));

    socket.on("notification", (notification: AppNotification) => {
      if (notification.userId !== user.id || seen.has(notification.id)) return;
      seen.add(notification.id);
      void syncNotifications();
      // Assignments and stage changes mean CRM data changed for this user.
      void invalidateCrm(queryClient);
      const href = notificationHref(notification);
      toast.info(notification.title, {
        id: notification.id,
        description: notification.message,
        action: href ? { label: "View", onClick: () => router.push(href) } : undefined,
      });
    });

    socket.on("session_expired", () => {
      socket.disconnect();
      sessionStore.end("expired");
    });

    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    socket.on("connect_error", (error) => {
      setStatus("offline");
      // Network errors retry on their own (socket.active stays true). A refusal
      // by the server's auth middleware does not, so check the token over REST:
      // a 401 there ends the session; if the token is still valid (e.g. the
      // database was briefly down), try again shortly.
      if (!socket.active && error.message === "Unauthorized") {
        api.auth.me().then(
          () => {
            retryTimer = setTimeout(() => socket.connect(), 3_000);
          },
          () => undefined,
        );
      }
    });

    return () => {
      clearTimeout(retryTimer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [token, user.id, queryClient, router]);

  return <RealtimeStatusContext.Provider value={status}>{children}</RealtimeStatusContext.Provider>;
}
