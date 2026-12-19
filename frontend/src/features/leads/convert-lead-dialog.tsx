"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/fields";
import { FormError } from "@/components/ui/states";
import { api } from "@/lib/api";
import { isAdmin, useCurrentUser } from "@/lib/auth";
import { MONEY_PATTERN, humanize } from "@/lib/format";
import { useAssignableUsers } from "@/lib/hooks";
import { invalidateCrm } from "@/lib/query-keys";
import { DEAL_STAGES, type ConvertLeadInput, type DealStage, type Lead } from "@/lib/types";

/** Converts a QUALIFIED lead into a deal (POST /leads/{id}/convert). */
export function ConvertLeadDialog({
  lead,
  onClose,
  onConverted,
}: {
  lead: Lead | null;
  onClose: () => void;
  onConverted?: (dealId: string) => void;
}) {
  return (
    <Dialog
      open={Boolean(lead)}
      onClose={onClose}
      title="Convert lead to deal"
      description={lead ? `${lead.name} · ${lead.company}` : undefined}
    >
      {lead && <ConvertForm lead={lead} onClose={onClose} onConverted={onConverted} />}
    </Dialog>
  );
}

function ConvertForm({
  lead,
  onClose,
  onConverted,
}: {
  lead: Lead;
  onClose: () => void;
  onConverted?: (dealId: string) => void;
}) {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const assignable = useAssignableUsers();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: `${lead.company} – ${lead.name}`.slice(0, 150),
    value: "",
    expectedClosingDate: "",
    stage: "PROSPECTING" as DealStage,
    ownerId: lead.assignedUserId ?? user.id,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (input: ConvertLeadInput) => api.leads.convert(lead.id, input),
    onSuccess: async (deal) => {
      await invalidateCrm(queryClient);
      toast.success(`Deal "${deal.name}" created from lead`);
      onClose();
      onConverted?.(deal.id);
    },
  });

  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!form.name.trim()) found.name = "Deal name is required.";
    if (!MONEY_PATTERN.test(form.value.trim())) {
      found.value = "Enter an amount of 0 or more with at most 2 decimals.";
    }
    if (!form.expectedClosingDate) found.expectedClosingDate = "Choose the expected closing date.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    mutation.mutate({
      name: form.name.trim(),
      value: form.value.trim(),
      expectedClosingDate: form.expectedClosingDate,
      stage: form.stage,
      ...(admin ? { ownerId: form.ownerId } : {}),
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormError error={mutation.error} />
      <Field label="Deal name" error={errors.name} required>
        {(props) => <Input {...props} value={form.name} onChange={set("name")} maxLength={150} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Value" error={errors.value} required hint="Exact amount, e.g. 125000.50">
          {(props) => <Input {...props} inputMode="decimal" value={form.value} onChange={set("value")} />}
        </Field>
        <Field label="Expected closing date" error={errors.expectedClosingDate} required>
          {(props) => (
            <Input {...props} type="date" value={form.expectedClosingDate} onChange={set("expectedClosingDate")} />
          )}
        </Field>
        <Field label="Stage">
          {(props) => (
            <Select {...props} value={form.stage} onChange={set("stage")}>
              {DEAL_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {humanize(stage)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {admin && (
          <Field label="Deal owner">
            {(props) => (
              <Select {...props} value={form.ownerId} onChange={set("ownerId")}>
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
      <p className="text-xs text-slate-500">
        The lead is marked as converted. A lead can be converted only once.
      </p>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          Convert to deal
        </Button>
      </div>
    </form>
  );
}
