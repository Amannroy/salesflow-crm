"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ErrorState } from "@/components/ui/states";
import { ApiError } from "@/lib/api-client";
import { CurrentUserContext, useMe, useSession } from "@/lib/auth";
import { sessionStore } from "@/lib/session";

function FullPageLoader() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center gap-2 text-sm text-slate-500">
      <Loader2 className="size-5 animate-spin text-indigo-600" aria-hidden />
      Loading SalesFlow CRM…
    </div>
  );
}

/**
 * Protects every page inside the app:
 * - no session → redirect to /login (remembering where the user was going);
 * - a stored session is re-validated with GET /auth/me before rendering;
 * - the session is ended when the token's lifetime runs out.
 * The API enforces all access rules itself; this only keeps the UI honest.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session !== null) return;
    const params = new URLSearchParams({ next: pathname });
    const reason = sessionStore.takeEndReason();
    if (reason) params.set("reason", reason);
    router.replace(`/login?${params.toString()}`);
  }, [session, pathname, router]);

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(
      () => sessionStore.end("expired"),
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [session]);

  if (!session) return <FullPageLoader />;
  if (me.isError) {
    // A 401 has already ended the session and the redirect is on its way.
    if (me.error instanceof ApiError && me.error.status === 401) return <FullPageLoader />;
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  if (!me.data) return <FullPageLoader />;

  return <CurrentUserContext.Provider value={me.data}>{children}</CurrentUserContext.Provider>;
}
