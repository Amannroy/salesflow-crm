import { redirect } from "next/navigation";

/** The app lives under /dashboard; signed-out visitors are sent on to /login. */
export default function Home() {
  redirect("/dashboard");
}
