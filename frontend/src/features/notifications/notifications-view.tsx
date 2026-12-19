"use client";

import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { NotificationItem } from "./notification-item";
import { useClampedPage } from "@/lib/hooks";
import { useNotificationActions, useNotificationList, useUnreadCount } from "./use-notifications";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

export function NotificationsView() {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const isRead = filter === "all" ? undefined : filter === "read";
  const list = useNotificationList({ page, limit: 15, isRead });
  useClampedPage(page, setPage, list.data?.meta.totalPages);
  const unread = useUnreadCount();
  const { markRead, markAllRead } = useNotificationActions();
  // Relative times are computed against the time the list was loaded.
  const now = list.dataUpdatedAt || 0;

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Assignments and deal stage changes for you. New notifications also appear in real time."
        actions={
          <Button
            variant="secondary"
            disabled={!unread.data}
            loading={markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            <CheckCheck className="size-4" aria-hidden />
            Mark all as read
          </Button>
        }
      />
      <Card>
        <div role="group" aria-label="Filter notifications" className="flex gap-1 border-b border-slate-200 px-4 pt-3">
          {FILTERS.map((option) => (
            <button
              key={option.value}
                type="button"
              aria-pressed={filter === option.value}
              onClick={() => {
                setFilter(option.value);
                setPage(1);
              }}
              className={`-mb-px border-b-2 px-3 pb-2.5 text-sm font-medium ${
                filter === option.value
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {option.label}
              {option.value === "unread" && unread.data ? (
                <span className="ml-1.5 rounded-full bg-indigo-100 px-1.5 py-0.5 text-xs text-indigo-700">{unread.data}</span>
              ) : null}
            </button>
          ))}
        </div>
        {list.isPending ? (
          <Spinner label="Loading notifications" />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data.data.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={filter === "unread" ? "No unread notifications" : "No notifications"}
            description="You'll be notified when records are assigned to you or your deals change stage."
          />
        ) : (
          <>
            <ul className="divide-y divide-slate-100" aria-label="Notifications" data-testid="notification-list">
              {list.data.data.map((notification) => (
                <li key={notification.id}>
                  <NotificationItem notification={notification} now={now} onMarkRead={(id) => markRead.mutate(id)} />
                </li>
              ))}
            </ul>
            <Pagination meta={list.data.meta} onPageChange={setPage} label="notifications" />
          </>
        )}
      </Card>
    </>
  );
}
