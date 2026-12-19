import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AuthGate } from "@/components/layout/auth-gate";
import { RealtimeNotifications } from "@/features/notifications/realtime";

/** Every page in this group requires a signed-in user. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGate>
      <RealtimeNotifications>
        <AppShell>{children}</AppShell>
      </RealtimeNotifications>
    </AuthGate>
  );
}
