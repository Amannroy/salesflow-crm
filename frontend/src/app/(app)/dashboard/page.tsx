import type { Metadata } from "next";
import { DashboardView } from "@/features/dashboard/dashboard-view";

// Rendered only after AuthGate confirms the session in the browser, so the
// page is intentionally left out of instant-navigation validation.
export const instant = false;

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return <DashboardView />;
}
