"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

export function useUnreadCount() {
  return useQuery({
    queryKey: [...queryKeys.notifications, "unread-count"],
    queryFn: api.notifications.unreadCount,
    select: (data) => data.unread,
  });
}

export function useNotificationList(params: { page: number; limit: number; isRead?: boolean }) {
  return useQuery({
    queryKey: [...queryKeys.notifications, "list", params],
    queryFn: () => api.notifications.list(params),
    placeholderData: (previous) => previous,
  });
}

export function useNotificationActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
  const onError = (error: unknown) => toast.error(errorMessage(error));

  const markRead = useMutation({
    mutationFn: api.notifications.markRead,
    onSuccess: refresh,
    onError,
  });
  const markAllRead = useMutation({
    mutationFn: api.notifications.markAllRead,
    onSuccess: async ({ updated }) => {
      await refresh();
      toast.success(updated === 1 ? "1 notification marked as read" : `${updated} notifications marked as read`);
    },
    onError,
  });
  return { markRead, markAllRead };
}
