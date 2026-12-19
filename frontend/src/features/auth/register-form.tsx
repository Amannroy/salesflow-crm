"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { FormError } from "@/components/ui/states";
import { api } from "@/lib/api";
import { useLogin } from "@/lib/auth";
import { EMAIL_PATTERN } from "@/lib/format";
import { useRedirectWhenSignedIn } from "./use-redirect-when-signed-in";

// Same limits as the API's RegisterDto.
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_BYTES = 72;

type Errors = Partial<Record<"name" | "email" | "password" | "confirm", string>>;

const EMPTY_FORM = { name: "", email: "", password: "", confirm: "" };

export function RegisterForm() {
  const router = useRouter();
  const login = useLogin();
  useRedirectWhenSignedIn("/dashboard");

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function validate(): Errors {
    const found: Errors = {};
    const name = form.name.trim();
    if (name.length < 2 || name.length > 100) found.name = "Enter your name (2–100 characters).";
    if (!EMAIL_PATTERN.test(form.email.trim())) found.email = "Enter a valid email address.";
    if (form.password.length < PASSWORD_MIN_LENGTH) {
      found.password = `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
    } else if (new TextEncoder().encode(form.password).length > PASSWORD_MAX_BYTES) {
      found.password = "This password is too long (maximum 72 bytes).";
    }
    if (form.confirm !== form.password) found.confirm = "Passwords do not match.";
    return found;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setPending(true);
    setError(null);
    try {
      const email = form.email.trim();
      await api.auth.register(form.name.trim(), email, form.password);
      await login(email, form.password);
      // Next keeps this page alive (hidden) after navigating away: reset it.
      setForm(EMPTY_FORM);
      setPending(false);
      router.replace("/dashboard");
    } catch (caught) {
      setError(caught);
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="text-xl font-semibold text-slate-900">Create your account</h1>
      <p className="mt-1 text-sm text-slate-500">
        New accounts join as sales representatives.
      </p>
      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        <FormError error={error} />
        <Field label="Full name" error={errors.name} required>
          {(props) => <Input {...props} autoComplete="name" value={form.name} onChange={set("name")} />}
        </Field>
        <Field label="Work email" error={errors.email} required>
          {(props) => (
            <Input {...props} type="email" autoComplete="email" value={form.email} onChange={set("email")} />
          )}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters." required>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={set("password")}
            />
          )}
        </Field>
        <Field label="Confirm password" error={errors.confirm} required>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              onChange={set("confirm")}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" loading={pending}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-500">
          Sign in
        </Link>
      </p>
    </>
  );
}
