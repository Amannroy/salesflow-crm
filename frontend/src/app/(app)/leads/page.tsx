import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui/states";
import { LeadsView } from "@/features/leads/leads-view";

// Rendered only after AuthGate confirms the session in the browser, so the
// page is intentionally left out of instant-navigation validation.
export const instant = false;

export const metadata: Metadata = { title: "Leads" };

export default function LeadsPage() {
  return (
    <Suspense fallback={<Spinner label="Loading leads" />}>
      <LeadsView />
    </Suspense>
  );
}
