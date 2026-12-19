import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui/states";
import { DealsView } from "@/features/deals/deals-view";

// Rendered only after AuthGate confirms the session in the browser, so the
// page is intentionally left out of instant-navigation validation.
export const instant = false;

export const metadata: Metadata = { title: "Deals" };

export default function DealsPage() {
  return (
    <Suspense fallback={<Spinner label="Loading deals" />}>
      <DealsView />
    </Suspense>
  );
}
