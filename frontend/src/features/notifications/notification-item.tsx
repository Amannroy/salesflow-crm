"use client";

import { Briefcase, CheckSquare, GitBranch, UserPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { AppNotification, NotificationType } from "@/lib/types";
import { notificationHref } from "./links";

const icons: Record<NotificationType, LucideIcon> = {
  LEAD_ASSIGNED: UserPlus,
  DEAL_ASSIGNED: Briefcase,
  DEAL_STAGE_CHANGED: GitBranch,
  TASK_ASSIGNED: CheckSquare,
};

export function NotificationItem({
  notification,
  now,
  onOpen,
  onMarkRead,
  compact = false,
}: {
  notification: AppNotification;
  now: number;
  onOpen?: () => void;
  onMarkRead?: (id: string) => void;
  compact?: boolean;
}) {
  const Icon = icons[notification.type] ?? UserPlus;
  const href = notificationHref(notification);
  const unread = !notification.isRead;

  const open = () => {
    if (unread) onMarkRead?.(notification.id);
    onOpen?.();
  };

  const body = (
    <>
      <span
        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${unread ? "bg-indigo-50 text-indigo-600" : "bg-slate-100 text-slate-400"}`}
      >
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm ${unread ? "font-semibold text-slate-900" : "font-medium text-slate-700"}`}>
          {notification.title}
          {unread && <span className="sr-only"> (unread)</span>}
        </span>
        <span className={`block text-sm text-slate-600 ${compact ? "line-clamp-2" : ""}`}>
          {notification.message}
        </span>
        <time
          dateTime={notification.createdAt}
          title={formatDateTime(notification.createdAt)}
          className="mt-0.5 block text-xs text-slate-400"
        >
          {formatRelative(notification.createdAt, now)}
        </time>
      </span>
      {unread && <span className="mt-2 size-2 shrink-0 rounded-full bg-indigo-600" aria-hidden />}
    </>
  );

  return (
    <div className={`flex items-start gap-2 ${unread ? "bg-indigo-50/40" : ""}`}>
      {href ? (
        <Link href={href} onClick={open} className="flex min-w-0 flex-1 gap-3 px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600">
          {body}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 gap-3 px-4 py-3">{body}</div>
      )}
      {!compact && unread && onMarkRead && (
        <button
          type="button"
          onClick={() => onMarkRead(notification.id)}
          className="mr-3 mt-3 shrink-0 rounded-md px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          Mark as read
        </button>
      )}
    </div>
  );
}
