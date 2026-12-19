import type { AppNotification } from "@/lib/types";

/** The page a notification refers to; `open` asks that page to show the record. */
export function notificationHref(notification: AppNotification): string | null {
  const meta = notification.metadata ?? {};
  const id = (key: string) => (typeof meta[key] === "string" ? (meta[key] as string) : null);
  switch (notification.type) {
    case "LEAD_ASSIGNED":
      return id("leadId") ? `/leads?open=${id("leadId")}` : "/leads";
    case "DEAL_ASSIGNED":
    case "DEAL_STAGE_CHANGED":
      return id("dealId") ? `/deals?open=${id("dealId")}` : "/deals";
    case "TASK_ASSIGNED":
      return "/tasks";
    default:
      return null;
  }
}
