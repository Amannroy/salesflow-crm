"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { invalidateCrm, queryKeys } from "@/lib/query-keys";
import { DEAL_STAGES, type Deal, type DealInput, type DealStage } from "@/lib/types";

type Mode = "direct" | "lead";

/**
 * Create a deal directly, create one from a qualified lead (conversion), or
 * edit a deal. Money is kept as the exact string the user typed.
 */
export function DealFormDialog({
  open,
  deal,
  onClose,
  onCreated,
}: {
  open: boolean;
  deal: Deal | null;
  onClose: () => void;
  onCreated?: (deal: Deal) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={deal ? "Edit deal" : "New deal"} size="lg">
      <DealForm deal={deal} onDone={onClose} onCreated={onCreated} />
    </Dialog>
  );
}

function DealForm({
  deal,
  onDone,
  onCreated,
}: {
  deal: Deal | null;
  onDone: () => void;
  onCreated?: (deal: Deal) => void;
}) {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const assignable = useAssignableUsers();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("direct");
  const [leadId, setLeadId] = useState("");
  const [form, setForm] = useState({
    name: deal?.name ?? "",
    value: deal?.value ?? "",
    expectedClosingDate: deal?.expectedClosingDate ?? "",
    stage: (deal?.stage ?? "PROSPECTING") as DealStage,
    ownerId: deal?.ownerId ?? user.id,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const qualified = useQuery({
    queryKey: [...queryKeys.leads, "qualified-for-conversion"],
    queryFn: () => api.leads.list({ status: "QUALIFIED", limit: 100, sortBy: "name", sortOrder: "asc" }),
    enabled: !deal && mode === "lead",
  });

  const mutation = useMutation({
    mutationFn: (input: Partial<DealInput>) => {
      if (deal) return api.deals.update(deal.id, input);
      if (mode === "lead") return api.leads.convert(leadId, input as DealInput);
      return api.deals.create(input as DealInput);
    },
    onSuccess: async (saved) => {
      await invalidateCrm(queryClient);
      toast.success(deal ? "Deal updated" : `Deal "${saved.name}" created`);
      onDone();
      if (!deal) onCreated?.(saved);
    },
  });

  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const fromLead = !deal && mode === "lead";
    if (fromLead && !leadId) found.leadId = "Choose a qualified lead.";
    if (!fromLead && !form.name.trim()) found.name = "Deal name is required.";
    if (!MONEY_PATTERN.test(form.value.trim())) found.value = "Enter an amount of 0 or more with at most 2 decimals.";
    if (!form.expectedClosingDate) found.expectedClosingDate = "Choose the expected closing date.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const values: DealInput = {
      name: form.name.trim(),
      value: form.value.trim(),
      expectedClosingDate: form.expectedClosingDate,
      stage: form.stage,
      ...(admin ? { ownerId: form.ownerId } : {}),
    };
    if (!deal) {
      // For a conversion the name is optional (defaults to the lead's name).
      mutation.mutate(fromLead && !values.name ? { ...values, name: undefined } : values);
      return;
    }
    const changes: Partial<DealInput> = {};
    (Object.keys(values) as (keyof DealInput)[]).forEach((key) => {
      if (values[key] !== deal[key]) Object.assign(changes, { [key]: values[key] });
    });
    if (Object.keys(changes).length === 0) {
      onDone();
      return;
    }
    mutation.mutate(changes);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormError error={mutation.error} />
      {!deal && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">Create from</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["direct", "New deal", "Start a deal without a lead"],
                ["lead", "Qualified lead", "Convert a qualified lead into a deal"],
              ] as const
            ).map(([value, title, text]) => (
              <label
                key={value}
                className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${mode === value ? "border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500" : "border-slate-200"}`}
              >
                <input
                  type="radio"
                  name="deal-mode"
                  value={value}
                  checked={mode === value}
                  onChange={() => setMode(value)}
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <span className="block font-medium text-slate-900">{title}</span>
                  <span className="block text-xs text-slate-500">{text}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {!deal && mode === "lead" && (
        <Field
          label="Qualified lead"
          required
          error={errors.leadId}
          hint={qualified.data?.data.length === 0 ? "There are no qualified leads you can convert." : undefined}
        >
          {(props) => (
            <Select
              {...props}
              value={leadId}
              onChange={(event) => {
                setLeadId(event.target.value);
                const lead = qualified.data?.data.find((item) => item.id === event.target.value);
                if (lead && admin && lead.assignedUserId) {
                  setForm((current) => ({ ...current, ownerId: lead.assignedUserId! }));
                }
              }}
            >
              <option value="">{qualified.isPending ? "Loading…" : "Select a lead"}</option>
              {qualified.data?.data.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.name} · {lead.company}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}

      <Field
        label="Deal name"
        error={errors.name}
        required={deal !== null || mode === "direct"}
        hint={!deal && mode === "lead" ? "Optional. Defaults to the lead's name." : undefined}
      >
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
        <Field label="Stage" hint={deal ? "Stage changes are recorded in the deal history." : undefined}>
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
                {deal && !assignable.some((person) => person.id === deal.ownerId) && (
                  <option value={deal.ownerId}>{deal.owner.name}</option>
                )}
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
      {!admin && !deal && <p className="text-xs text-slate-500">You will own this deal.</p>}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {deal ? "Save changes" : mode === "lead" ? "Convert to deal" : "Create deal"}
        </Button>
      </div>
    </form>
  );
}
