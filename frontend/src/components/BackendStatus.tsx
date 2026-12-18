"use client";

import { useEffect, useState } from "react";
import { API_URL, fetchHealth, type HealthResponse } from "@/lib/api";

type Status =
  | { state: "loading" }
  | { state: "online"; data: HealthResponse }
  | { state: "error"; message: string };

const TIMEOUT_MS = 5000;

export function BackendStatus() {
  const [status, setStatus] = useState<Status>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort("timeout"), TIMEOUT_MS);

    fetchHealth(controller.signal)
      .then((data) => setStatus({ state: "online", data }))
      .catch((err: unknown) => {
        if (controller.signal.reason === "unmount") return;
        const message =
          controller.signal.reason === "timeout"
            ? `Timed out after ${TIMEOUT_MS / 1000}s`
            : err instanceof Error
              ? err.message
              : "Unknown error";
        setStatus({ state: "error", message });
      })
      .finally(() => clearTimeout(timer));

    return () => {
      clearTimeout(timer);
      controller.abort("unmount");
    };
  }, [attempt]);

  const retry = () => {
    setStatus({ state: "loading" });
    setAttempt((n) => n + 1);
  };

  return (
    <section
      aria-live="polite"
      className="w-full rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Backend status
        </h2>
        <StatusBadge state={status.state} />
      </div>

      <div className="mt-4 text-sm text-zinc-700 dark:text-zinc-300">
        {status.state === "loading" && <p>Checking API connectivity…</p>}

        {status.state === "online" && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-zinc-500">Service</dt>
            <dd className="font-mono">{status.data.service}</dd>
            <dt className="text-zinc-500">Checked at</dt>
            <dd className="font-mono">
              {new Date(status.data.timestamp).toLocaleTimeString()}
            </dd>
            <dt className="text-zinc-500">Uptime</dt>
            <dd className="font-mono">{status.data.uptime.toFixed(0)}s</dd>
          </dl>
        )}

        {status.state === "error" && (
          <div className="space-y-3">
            <p>
              Could not reach the API at{" "}
              <code className="font-mono">{API_URL}/health</code>.
            </p>
            <p className="font-mono text-red-600 dark:text-red-400">
              {status.message}
            </p>
            <button
              type="button"
              onClick={retry}
              className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function StatusBadge({ state }: { state: Status["state"] }) {
  const styles = {
    loading: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    online:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
    error: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  }[state];
  const label = { loading: "Checking", online: "Online", error: "Offline" }[
    state
  ];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${styles}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full bg-current ${state === "loading" ? "animate-pulse" : ""}`}
      />
      {label}
    </span>
  );
}
