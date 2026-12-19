"use client";

import { Field, Select } from "@/components/ui/fields";
import { formatCalendarDate, formatMoney, humanize } from "@/lib/format";
import { DEAL_STAGES, type Deal, type DealStage } from "@/lib/types";
import { useDealStage } from "./use-deal-stage";

/**
 * Pipeline board: one column per stage. Deals move with the stage selector on
 * each card (keyboard- and touch-friendly), which calls the same PATCH
 * endpoint as the detail view; there is deliberately no drag and drop.
 */
export function PipelineBoard({ deals, onOpen }: { deals: Deal[]; onOpen: (id: string) => void }) {
  const stage = useDealStage();
  return (
    <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-5">
      {DEAL_STAGES.map((column) => {
        const items = deals.filter((deal) => deal.stage === column);
        return (
          <section key={column} aria-label={`${humanize(column)} deals`} className="flex min-w-0 flex-col rounded-lg bg-slate-50 p-3">
            <h3 className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
              {humanize(column)}
              <span className="rounded-full bg-white px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">{items.length}</span>
            </h3>
            <div className="space-y-2">
              {items.length === 0 && <p className="py-4 text-center text-xs text-slate-400">No deals</p>}
              {items.map((deal) => (
                <article key={deal.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                  <button
                    type="button"
                    onClick={() => onOpen(deal.id)}
                    className="block w-full text-left text-sm font-medium text-slate-900 hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    {deal.name}
                  </button>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{formatMoney(deal.value)}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {deal.owner.name} · closes {formatCalendarDate(deal.expectedClosingDate)}
                  </p>
                  <Field label={`Move ${deal.name} to stage`} hideLabel className="mt-2">
                    {(props) => (
                      <Select
                        {...props}
                        className="h-8! text-xs"
                        value={deal.stage}
                        disabled={stage.isPending && stage.variables?.id === deal.id}
                        onChange={(event) => stage.mutate({ id: deal.id, stage: event.target.value as DealStage })}
                      >
                        {DEAL_STAGES.map((value) => (
                          <option key={value} value={value}>
                            {humanize(value)}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
