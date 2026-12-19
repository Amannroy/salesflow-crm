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
import { EDITABLE_LEAD_STATUSES, leadStatusOptions } from "@/lib/crm-rules";
import { EMAIL_PATTERN, PHONE_PATTERN, humanize } from "@/lib/format";
import { useAssignableUsers } from "@/lib/hooks";
import { invalidateCrm } from "@/lib/query-keys";
import type { EditableLeadStatus, Lead, LeadInput } from "@/lib/types";

type FormState = {
  name: string;
  email: string;
  phone: string;
  company: string;
  source: string;
  status: EditableLeadStatus;
  /** "" means unassigned. */
  assignedUserId: string;
};

type Errors = Partial<Record<keyof FormState, string>>;

function initialState(lead: Lead | null, defaultAssignee: string): FormState {
  return {
    name: lead?.name ?? "",
    email: lead?.email ?? "",
    phone: lead?.phone ?? "",
    company: lead?.company ?? "",
    source: lead?.source ?? "",
    status: lead && lead.status !== "CONVERTED" ? lead.status : "NEW",
    assignedUserId: lead ? (lead.assignedUserId ?? "") : defaultAssignee,
  };
}

function validate(form: FormState): Errors {
  const errors: Errors = {};
  const required = (key: keyof FormState, label: string, max: number) => {
    const value = form[key].trim();
    if (!value) errors[key] = `${label} is required.`;
    else if (value.length > max) errors[key] = `${label} must be at most ${max} characters.`;
  };
  required("name", "Name", 150);
  required("company", "Company", 150);
  required("source", "Source", 100);
  if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = "Enter a valid email address.";
  if (!PHONE_PATTERN.test(form.phone.trim())) errors.phone = "Enter a valid phone number, e.g. +91 98765 43210.";
  return errors;
}

/** Create or edit a lead. Only the fields that changed are sent on edit. */
export function LeadFormDialog({
  open,
  lead,
  onClose,
}: {
  open: boolean;
  lead: Lead | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={lead ? "Edit lead" : "New lead"} size="lg">
      <LeadForm lead={lead} onDone={onClose} />
    </Dialog>
  );
}

function LeadForm({ lead, onDone }: { lead: Lead | null; onDone: () => void }) {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const assignable = useAssignableUsers();
  const queryClient = useQueryClient();
  // Admins create unassigned leads by default; reps' leads are always theirs.
  const [form, setForm] = useState(() => initialState(lead, ""));
  const [errors, setErrors] = useState<Errors>({});

  const statusOptions = lead ? leadStatusOptions(lead.status) : EDITABLE_LEAD_STATUSES;

  const mutation = useMutation({
    mutationFn: (input: Partial<LeadInput>) =>
      lead ? api.leads.update(lead.id, input) : api.leads.create(input as LeadInput),
    onSuccess: async (saved) => {
      await invalidateCrm(queryClient);
      toast.success(lead ? "Lead updated" : `Lead "${saved.name}" created`);
      onDone();
    },
  });

  const set = (key: keyof FormState) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const values: LeadInput = {
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      company: form.company.trim(),
      source: form.source.trim(),
      status: form.status,
    };
    if (admin) values.assignedUserId = form.assignedUserId || null;

    if (!lead) {
      mutation.mutate(values);
      return;
    }
    const before = initialState(lead, "");
    const changes: Partial<LeadInput> = {};
    (Object.keys(values) as (keyof LeadInput)[]).forEach((key) => {
      const original = key === "assignedUserId" ? before.assignedUserId || null : before[key];
      if (values[key] !== original) Object.assign(changes, { [key]: values[key] });
    });
    if (Object.keys(changes).length === 0) {
      onDone();
      return;
    }
    mutation.mutate(changes);
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormError error={mutation.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Contact name" error={errors.name} required>
          {(props) => <Input {...props} value={form.name} onChange={set("name")} maxLength={150} />}
        </Field>
        <Field label="Email" error={errors.email} required hint="Each lead must have a unique email.">
          {(props) => <Input {...props} type="email" value={form.email} onChange={set("email")} />}
        </Field>
        <Field label="Phone" error={errors.phone} required>
          {(props) => <Input {...props} type="tel" value={form.phone} onChange={set("phone")} />}
        </Field>
        <Field label="Company" error={errors.company} required>
          {(props) => <Input {...props} value={form.company} onChange={set("company")} maxLength={150} />}
        </Field>
        <Field label="Source" error={errors.source} required hint="e.g. Website, Referral, Event">
          {(props) => <Input {...props} value={form.source} onChange={set("source")} maxLength={100} />}
        </Field>
        <Field label="Status" hint={lead ? "Only valid next statuses are listed." : undefined}>
          {(props) => (
            <Select {...props} value={form.status} onChange={set("status")}>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {humanize(status)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {admin && (
          <Field label="Assigned sales rep" className="sm:col-span-2">
            {(props) => (
              <Select {...props} value={form.assignedUserId} onChange={set("assignedUserId")}>
                <option value="">Unassigned</option>
                {lead?.assignedUser &&
                  !assignable.some((person) => person.id === lead.assignedUserId) && (
                    <option value={lead.assignedUser.id}>{lead.assignedUser.name}</option>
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
      {!admin && !lead && (
        <p className="mt-4 text-xs text-slate-500">The lead will be assigned to you.</p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {lead ? "Save changes" : "Create lead"}
        </Button>
      </div>
    </form>
  );
}
