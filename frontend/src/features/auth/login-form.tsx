"use client";

import { Info } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { FormError } from "@/components/ui/states";
import { ApiError } from "@/lib/api-client";
import { useLogin } from "@/lib/auth";
import { EMAIL_PATTERN } from "@/lib/format";
import { safeNext, useRedirectWhenSignedIn } from "./use-redirect-when-signed-in";

const REASONS: Record<string, string> = {
  expired: "Your session has expired. Please sign in again.",
  logout: "You have signed out.",
};

export function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const reason = REASONS[params.get("reason") ?? ""];
  const router = useRouter();
  const login = useLogin();
  useRedirectWhenSignedIn(next);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found: typeof errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) found.email = "Enter a valid email address.";
    if (!password) found.password = "Enter your password.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setPending(true);
    setError(null);
    try {
      await login(email.trim(), password);
      // Next keeps this page alive (hidden) after navigating away, so reset
      // it: no stuck spinner and no password left in the DOM.
      setPassword("");
      setPending(false);
      router.replace(next);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 401
          ? new ApiError(401, ["Incorrect email or password."])
          : caught,
      );
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="text-xl font-semibold text-slate-900">Sign in</h1>
      <p className="mt-1 text-sm text-slate-500">Welcome back. Sign in to your workspace.</p>

      {reason && !error && (
        <div role="status" className="mt-4 flex gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm text-sky-800">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {reason}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <FormError error={error} />
        <Field label="Email" error={errors.email} required>
          {(props) => (
            <Input
              {...props}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password} required>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" loading={pending}>
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-500">
        New to SalesFlow?{" "}
        <Link href="/register" className="font-medium text-indigo-600 hover:text-indigo-500">
          Create an account
        </Link>
      </p>
    </>
  );
}
