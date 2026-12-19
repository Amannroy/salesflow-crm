"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/lib/auth";

/** Only same-site paths are accepted as a post-login destination. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

/** A signed-in user opening /login or /register goes straight to the app. */
export function useRedirectWhenSignedIn(next: string) {
  const session = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session) router.replace(next);
  }, [session, next, router]);
}
