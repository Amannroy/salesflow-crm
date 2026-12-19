import type { Metadata } from "next";
import { ProfileView } from "@/features/auth/profile-view";

// Rendered only after AuthGate confirms the session in the browser, so the
// page is intentionally left out of instant-navigation validation.
export const instant = false;

export const metadata: Metadata = { title: "Your profile" };

export default function ProfilePage() {
  return <ProfileView />;
}
