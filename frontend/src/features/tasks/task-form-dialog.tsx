"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { FormError } from "@/components/ui/states";
import { api } from "@/lib/api";
import { isAdmin, useCurrentUser } from "@/lib/auth";
import { fromDateTimeLocal, humanize, toDateTimeLocal } from "@/lib/format";
import { useAssignableUsers, useDebounced } from "@/lib/hooks";
import { invalidateCrm, queryKeys } from "@/lib/query-keys";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Task,
  type TaskInput,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/types";

/** A record a new task is created on, e.g. from a lead's or deal's detail view. */
export interface TaskLinkPreset {
  leadId?: string;
  dealId?: string;
  label: string;
  /** Owner of the record; an admin's new task defaults to them. */
  ownerId: string | null;
}

type LinkType = "lead" | "deal";

interface Linked {
  type: LinkType;
  id: string;
  label: string;
  ownerId: string | null;
}

export function TaskFormDialog({
  open,
  task,
  preset,
  onClose,
}: {
  open: boolean;
  task: Task | null;
  preset?: TaskLinkPreset;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={task ? "Edit task" : "New task"} size="lg">
      <TaskForm task={task} preset={preset} onDone={onClose} />
    </Dialog>
  );
}

function initialLink(task: Task | null, preset?: TaskLinkPreset): Linked | null {
  if (task?.lead) return { type: "lead", id: task.lead.id, label: task.lead.name, ownerId: null };
  if (task?.deal) return { type: "deal", id: task.deal.id, label: task.deal.name, ownerId: null };
  if (preset?.leadId) return { type: "lead", id: preset.leadId, label: preset.label, ownerId: preset.ownerId };
  if (preset?.dealId) return { type: "deal", id: preset.dealId, label: preset.label, ownerId: preset.ownerId };
  return null;
}

function TaskForm({ task, preset, onDone }: { task: Task | null; preset?: TaskLinkPreset; onDone: () => void }) {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const assignable = useAssignableUsers();
  const queryClient = useQueryClient();

  const [link, setLink] = useState<Linked | null>(() => initialLink(task, preset));
  const [linkType, setLinkType] = useState<LinkType>(link?.type ?? "lead");
  const [form, setForm] = useState(() => ({
    title: task?.title ?? "",
    description: task?.description ?? "",
    dueDate: task ? toDateTimeLocal(task.dueDate) : "",
    priority: (task?.priority ?? "MEDIUM") as TaskPriority,
    status: (task?.status ?? "PENDING") as TaskStatus,
    assigneeId: task?.assigneeId ?? (admin && preset?.ownerId ? preset.ownerId : user.id),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (input: Partial<TaskInput>) =>
      task ? api.tasks.update(task.id, input) : api.tasks.create(input as TaskInput),
    onSuccess: async (saved) => {
      await invalidateCrm(queryClient);
      toast.success(task ? "Task updated" : `Task "${saved.title}" created`);
      onDone();
    },
  });

  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function chooseLink(next: Linked | null) {
    setLink(next);
    // Admins: default the assignee to the record's owner, who can see it.
    if (admin && next?.ownerId && !task) setForm((current) => ({ ...current, assigneeId: next.ownerId! }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!form.title.trim()) found.title = "Title is required.";
    if (!form.dueDate || Number.isNaN(new Date(form.dueDate).getTime())) found.dueDate = "Choose a due date and time.";
    if (!link) found.link = `Choose the ${linkType} this task is for.`;
    setErrors(found);
    if (Object.keys(found).length > 0 || !link) return;

    const values: TaskInput = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      dueDate: fromDateTimeLocal(form.dueDate),
      priority: form.priority,
      status: form.status,
      ...(link.type === "lead" ? { leadId: link.id } : { dealId: link.id }),
      ...(admin ? { assigneeId: form.assigneeId } : {}),
    };
    if (!task) {
      if (values.description === null) delete values.description;
      mutation.mutate(values);
      return;
    }

    const changes: Partial<TaskInput> = {};
    if (values.title !== task.title) changes.title = values.title;
    if (values.description !== task.description) changes.description = values.description;
    if (form.dueDate !== toDateTimeLocal(task.dueDate)) changes.dueDate = values.dueDate;
    if (values.priority !== task.priority) changes.priority = values.priority;
    if (values.status !== task.status) changes.status = values.status;
    if (admin && values.assigneeId !== task.assigneeId) changes.assigneeId = values.assigneeId;
    if (link.type === "lead" && link.id !== task.leadId) changes.leadId = link.id;
    if (link.type === "deal" && link.id !== task.dealId) changes.dealId = link.id;
    if (Object.keys(changes).length === 0) {
      onDone();
      return;
    }
    mutation.mutate(changes);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormError error={mutation.error} />
      <Field label="Title" error={errors.title} required>
        {(props) => <Input {...props} value={form.title} onChange={set("title")} maxLength={200} />}
      </Field>
      <Field label="Description">
        {(props) => <Textarea {...props} rows={3} value={form.description} onChange={set("description")} maxLength={5000} />}
      </Field>

      <fieldset className="rounded-lg border border-slate-200 p-4">
        <legend className="px-1 text-sm font-medium text-slate-700">
          Linked record <span className="text-red-600" aria-hidden>*</span>
        </legend>
        {preset && !task ? (
          <p className="text-sm text-slate-700">
            {humanize(link?.type ?? "lead")}: <span className="font-medium">{link?.label}</span>
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
            <Field label="Record type" hideLabel>
              {(props) => (
                <Select
                  {...props}
                  value={linkType}
                  onChange={(event) => {
                    setLinkType(event.target.value as LinkType);
                    chooseLink(null);
                  }}
                >
                  <option value="lead">Lead</option>
                  <option value="deal">Deal</option>
                </Select>
              )}
            </Field>
            <RecordPicker type={linkType} value={link} onChange={chooseLink} error={errors.link} />
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">A task belongs to exactly one lead or one deal you can access.</p>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Due" error={errors.dueDate} required hint="Your local time">
          {(props) => <Input {...props} type="datetime-local" value={form.dueDate} onChange={set("dueDate")} />}
        </Field>
        <Field label="Priority">
          {(props) => (
            <Select {...props} value={form.priority} onChange={set("priority")}>
              {TASK_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Status">
          {(props) => (
            <Select {...props} value={form.status} onChange={set("status")}>
              {TASK_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      {admin ? (
        <Field label="Assignee" hint="The assignee must be an admin or the owner of the linked record.">
          {(props) => (
            <Select {...props} value={form.assigneeId} onChange={set("assigneeId")}>
              {task && !assignable.some((person) => person.id === task.assigneeId) && (
                <option value={task.assignee.id}>{task.assignee.name}</option>
              )}
              {assignable.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        !task && <p className="text-xs text-slate-500">The task will be assigned to you.</p>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {task ? "Save changes" : "Create task"}
        </Button>
      </div>
    </form>
  );
}

/** Search the leads or deals the user can access (the API applies the scope). */
function RecordPicker({
  type,
  value,
  onChange,
  error,
}: {
  type: LinkType;
  value: Linked | null;
  onChange: (value: Linked | null) => void;
  error?: string;
}) {
  const [search, setSearch] = useState("");
  const term = useDebounced(search.trim());
  const options = useQuery({
    queryKey: [...(type === "lead" ? queryKeys.leads : queryKeys.deals), "picker", term],
    queryFn: async (): Promise<Linked[]> => {
      if (type === "lead") {
        const page = await api.leads.list({ search: term || undefined, limit: 25, sortBy: "name", sortOrder: "asc" });
        return page.data.map((lead) => ({
          type: "lead",
          id: lead.id,
          label: `${lead.name} · ${lead.company}`,
          ownerId: lead.assignedUserId,
        }));
      }
      const page = await api.deals.list({ search: term || undefined, limit: 25, sortBy: "name", sortOrder: "asc" });
      return page.data.map((deal) => ({ type: "deal", id: deal.id, label: deal.name, ownerId: deal.ownerId }));
    },
  });

  const list = options.data ?? [];
  const includesValue = value && list.some((option) => option.id === value.id);

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Field label={`Search ${type}s`} hideLabel>
        {(props) => (
          <Input
            {...props}
            type="search"
            placeholder={`Search ${type}s…`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
      </Field>
      <Field label={type === "lead" ? "Lead" : "Deal"} hideLabel error={error}>
        {(props) => (
          <Select
            {...props}
            value={value?.id ?? ""}
            onChange={(event) => onChange(list.find((option) => option.id === event.target.value) ?? null)}
          >
            <option value="">{options.isPending ? "Loading…" : `Select a ${type}`}</option>
            {value && !includesValue && <option value={value.id}>{value.label}</option>}
            {list.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  );
}
