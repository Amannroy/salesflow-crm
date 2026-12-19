"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/states";
import { NotificationItem } from "@/features/notifications/notification-item";
import {
  useNotificationActions,
  useNotificationList,
  useUnreadCount,
} from "@/features/notifications/use-notifications";

function BellPanel({ onClose }: { onClose: () => void }) {
  const list = useNotificationList({ page: 1, limit: 8 });
  const { markRead, markAllRead } = useNotificationActions();
  const [now] = useState(() => Date.now());
  const hasUnread = list.data?.data.some((n) => !n.isRead);

  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="absolute right-0 top-full z-40 mt-2 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
        <button
          type="button"
          disabled={!hasUnread || markAllRead.isPending}
          onClick={() => markAllRead.mutate()}
          className="rounded text-xs font-medium text-indigo-600 hover:text-indigo-500 disabled:text-slate-300"
        >
          Mark all as read
        </button>
      </div>
      <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
        {list.isPending ? (
          <Spinner label="Loading notifications" />
        ) : list.isError ? (
          <p className="px-4 py-6 text-center text-sm text-red-600">Couldn&apos;t load notifications.</p>
        ) : list.data.data.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">You&apos;re all caught up.</p>
        ) : (
          list.data.data.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
              now={now}
              compact
              onOpen={onClose}
              onMarkRead={(id) => markRead.mutate(id)}
            />
          ))
        )}
      </div>
      <Link
        href="/notifications"
        onClick={onClose}
        className="block border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-center text-sm font-medium text-indigo-600 hover:bg-slate-100"
      >
        View all notifications
      </Link>
    </div>
  );
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
  const ref = useRef<HTMLDivElement>(null);
  const count = unread.data ?? 0;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
        className="relative rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        <Bell className="size-5" aria-hidden />
        {count > 0 && (
          <span
            data-testid="unread-count"
            className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      {open && <BellPanel onClose={() => setOpen(false)} />}
    </div>
  );
}
