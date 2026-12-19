import type { Metadata } from "next";
import { NotificationsView } from "@/features/notifications/notifications-view";

// Rendered only after AuthGate confirms the session in the browser, so the
// page is intentionally left out of instant-navigation validation.
export const instant = false;

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return <NotificationsView />;
}
