import type { Metadata } from "next";
import { TasksView } from "@/features/tasks/tasks-view";

// Rendered only after AuthGate confirms the session in the browser, so the
// page is intentionally left out of instant-navigation validation.
export const instant = false;

export const metadata: Metadata = { title: "Tasks" };

export default function TasksPage() {
  return <TasksView />;
}
