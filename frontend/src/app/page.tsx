import { BackendStatus } from "@/components/BackendStatus";

export default function Home() {
  return (
    <div className="flex flex-1 items-center justify-center bg-zinc-50 px-6 py-24 dark:bg-black">
      <main className="flex w-full max-w-xl flex-col gap-8">
        <header className="space-y-3">
          <p className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
            Phase 1 · Foundation
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            SalesFlow CRM
          </h1>
          <p className="text-lg leading-7 text-zinc-600 dark:text-zinc-400">
            Manage leads, deals and your sales pipeline in one place. This
            temporary page confirms the frontend can reach the API.
          </p>
        </header>

        <BackendStatus />
      </main>
    </div>
  );
}
