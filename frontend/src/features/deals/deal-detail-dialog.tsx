"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { DealStageBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailItem } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/fields";
import { ErrorState, Spinner } from "@/components/ui/states";
import { RelatedTasks } from "@/features/tasks/related-tasks";
import { api } from "@/lib/api";
import { isAdmin, useCurrentUser } from "@/lib/auth";
import { formatCalendarDate, formatDateTime, formatMoney, humanize } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { DEAL_STAGES, type Deal, type DealStage } from "@/lib/types";
import { useDealStage } from "./use-deal-stage";

export function DealDetailDialog({
  dealId,
  onClose,
  onEdit,
  onDelete,
}: {
  dealId: string | null;
  onClose: () => void;
  onEdit: (deal: Deal) => void;
  onDelete: (deal: Deal) => void;
}) {
  return (
    <Dialog open={Boolean(dealId)} onClose={onClose} title="Deal details" size="lg">
      {dealId && <DealDetail dealId={dealId} onEdit={onEdit} onDelete={onDelete} />}
    </Dialog>
  );
}

function DealDetail({
  dealId,
  onEdit,
  onDelete,
}: {
  dealId: string;
  onEdit: (deal: Deal) => void;
  onDelete: (deal: Deal) => void;
}) {
  const user = useCurrentUser();
  const deal = useQuery({
    queryKey: [...queryKeys.deals, "detail", dealId],
    queryFn: () => api.deals.get(dealId),
  });
  const history = useQuery({
    queryKey: [...queryKeys.deals, "history", dealId],
    queryFn: () => api.deals.history(dealId),
  });
  const stage = useDealStage();

  if (deal.isPending) return <Spinner label="Loading deal" />;
  if (deal.isError) return <ErrorState error={deal.error} onRetry={() => void deal.refetch()} />;
  const data = deal.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-slate-900">{data.name}</h3>
          <p className="text-2xl font-semibold tracking-tight text-slate-900" data-testid="deal-value">
            {formatMoney(data.value)}
          </p>
        </div>
        <DealStageBadge stage={data.stage} />
      </div>

      <dl className="grid gap-4 sm:grid-cols-3">
        <DetailItem label="Owner">{data.owner.name}</DetailItem>
        <DetailItem label="Expected closing">{formatCalendarDate(data.expectedClosingDate)}</DetailItem>
        <DetailItem label="Source lead">
          {data.lead ? (
            <Link href={`/leads?open=${data.lead.id}`} className="text-indigo-600 hover:text-indigo-500">
              {data.lead.name} · {data.lead.company}
            </Link>
          ) : (
            <span className="text-slate-400">None</span>
          )}
        </DetailItem>
        <DetailItem label="Created">{formatDateTime(data.createdAt)}</DetailItem>
        <DetailItem label="Last updated">{formatDateTime(data.updatedAt)}</DetailItem>
      </dl>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <Field label="Pipeline stage" className="w-full sm:w-56">
          {(props) => (
            <Select
              {...props}
              value={data.stage}
              disabled={stage.isPending}
              onChange={(event) => stage.mutate({ id: data.id, stage: event.target.value as DealStage })}
            >
              {DEAL_STAGES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => onEdit(data)}>
            <Pencil className="size-4" aria-hidden />
            Edit
          </Button>
          {isAdmin(user) && (
            <Button variant="secondary" className="text-red-600" onClick={() => onDelete(data)}>
              <Trash2 className="size-4" aria-hidden />
              Delete
            </Button>
          )}
        </div>
      </div>

      <section aria-labelledby="stage-history-title">
        <h4 id="stage-history-title" className="mb-2 text-sm font-semibold text-slate-900">
          Stage history
        </h4>
        {history.isPending ? (
          <Spinner label="Loading history" />
        ) : history.isError ? (
          <p className="text-sm text-red-600">Couldn&apos;t load the stage history.</p>
        ) : history.data.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-500">
            No stage changes yet. The deal started in {humanize(data.stage)}.
          </p>
        ) : (
          <ol className="space-y-3 border-l-2 border-slate-200 pl-4" data-testid="stage-history">
            {history.data
              .slice()
              .reverse()
              .map((entry) => (
                <li key={entry.id} className="relative text-sm">
                  <span className="absolute -left-[1.4rem] top-1.5 size-2.5 rounded-full border-2 border-white bg-indigo-500" aria-hidden />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <DealStageBadge stage={entry.previousStage} />
                    <ArrowRight className="size-3.5 text-slate-400" aria-label="to" />
                    <DealStageBadge stage={entry.newStage} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {entry.changedBy.name} · {formatDateTime(entry.createdAt)}
                  </p>
                </li>
              ))}
          </ol>
        )}
      </section>

      <RelatedTasks link={{ dealId: data.id, label: data.name, ownerId: data.ownerId }} />
    </div>
  );
}
