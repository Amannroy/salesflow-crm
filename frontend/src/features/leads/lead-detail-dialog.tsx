"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { LeadStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailItem } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/fields";
import { ErrorState, FormError, Spinner } from "@/components/ui/states";
import { RelatedTasks } from "@/features/tasks/related-tasks";
import { api } from "@/lib/api";
import { isAdmin, useCurrentUser } from "@/lib/auth";
import { leadStatusOptions } from "@/lib/crm-rules";
import { formatDateTime, humanize } from "@/lib/format";
import { useAssignableUsers } from "@/lib/hooks";
import { invalidateCrm, queryKeys } from "@/lib/query-keys";
import type { Lead, LeadInput } from "@/lib/types";

export function LeadDetailDialog({
  leadId,
  onClose,
  onEdit,
  onConvert,
  onDelete,
}: {
  leadId: string | null;
  onClose: () => void;
  onEdit: (lead: Lead) => void;
  onConvert: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
}) {
  return (
    <Dialog open={Boolean(leadId)} onClose={onClose} title="Lead details" size="lg">
      {leadId && (
        <LeadDetail leadId={leadId} onEdit={onEdit} onConvert={onConvert} onDelete={onDelete} />
      )}
    </Dialog>
  );
}

function LeadDetail({
  leadId,
  onEdit,
  onConvert,
  onDelete,
}: {
  leadId: string;
  onEdit: (lead: Lead) => void;
  onConvert: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
}) {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const queryClient = useQueryClient();
  const assignable = useAssignableUsers();
  const lead = useQuery({
    queryKey: [...queryKeys.leads, "detail", leadId],
    queryFn: () => api.leads.get(leadId),
  });

  const update = useMutation({
    mutationFn: (input: Partial<LeadInput>) => api.leads.update(leadId, input),
    onSuccess: async () => {
      await invalidateCrm(queryClient);
      toast.success("Lead updated");
    },
  });

  if (lead.isPending) return <Spinner label="Loading lead" />;
  if (lead.isError) return <ErrorState error={lead.error} onRetry={() => void lead.refetch()} />;
  const data = lead.data;
  const statusOptions = leadStatusOptions(data.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-slate-900">{data.name}</h3>
          <p className="text-sm text-slate-500">{data.company}</p>
        </div>
        <LeadStatusBadge status={data.status} />
      </div>

      <FormError error={update.error} />

      <dl className="grid gap-4 sm:grid-cols-3">
        <DetailItem label="Email">{data.email}</DetailItem>
        <DetailItem label="Phone">{data.phone}</DetailItem>
        <DetailItem label="Source">{data.source}</DetailItem>
        <DetailItem label="Assigned to">{data.assignedUser?.name ?? "Unassigned"}</DetailItem>
        <DetailItem label="Created">{formatDateTime(data.createdAt)}</DetailItem>
        <DetailItem label="Last updated">{formatDateTime(data.updatedAt)}</DetailItem>
      </dl>

      <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
        {data.status === "CONVERTED" ? (
          <div className="text-sm text-slate-600 sm:col-span-2">
            This lead was converted into a deal.{" "}
            {data.convertedDealId && (
              <Link href={`/deals?open=${data.convertedDealId}`} className="font-medium text-indigo-600 hover:text-indigo-500">
                View deal
              </Link>
            )}
          </div>
        ) : (
          <Field label="Status">
            {(props) => (
              <Select
                {...props}
                value={data.status}
                disabled={update.isPending}
                onChange={(event) => update.mutate({ status: event.target.value as LeadInput["status"] })}
              >
                {statusOptions.map((status) => (
                  <option key={status} value={status}>
                    {humanize(status)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {admin && (
          <Field label="Assigned sales rep">
            {(props) => (
              <Select
                {...props}
                value={data.assignedUserId ?? ""}
                disabled={update.isPending}
                onChange={(event) => update.mutate({ assignedUserId: event.target.value || null })}
              >
                <option value="">Unassigned</option>
                {assignable.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {data.status === "QUALIFIED" && (
          <Button onClick={() => onConvert(data)}>
            <ArrowRightLeft className="size-4" aria-hidden />
            Convert to deal
          </Button>
        )}
        {data.status !== "CONVERTED" && (
          <Button variant="secondary" onClick={() => onEdit(data)}>
            <Pencil className="size-4" aria-hidden />
            Edit
          </Button>
        )}
        {admin && (
          <Button variant="secondary" onClick={() => onDelete(data)} className="text-red-600">
            <Trash2 className="size-4" aria-hidden />
            Delete
          </Button>
        )}
      </div>

      <RelatedTasks link={{ leadId: data.id, label: data.name, ownerId: data.assignedUserId }} />
    </div>
  );
}
