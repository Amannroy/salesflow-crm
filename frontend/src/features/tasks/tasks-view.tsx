"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { OverdueBadge, PriorityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Field, Input, Select } from "@/components/ui/fields";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { api, type TaskListQuery } from "@/lib/api";
import { errorMessage } from "@/lib/api-client";
import { isAdmin, useCurrentUser } from "@/lib/auth";
import { formatDateTime, humanize } from "@/lib/format";
import { useAssignableUsers, useDebounced, useClampedPage } from "@/lib/hooks";
import { invalidateCrm, queryKeys } from "@/lib/query-keys";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type SortOrder,
  type Task,
  type TaskPriority,
  type TaskSortField,
  type TaskStatus,
} from "@/lib/types";
import { TaskFormDialog } from "./task-form-dialog";

const VIEWS = [
  { value: "", label: "All tasks" },
  { value: "upcoming", label: "Upcoming" },
  { value: "overdue", label: "Overdue" },
] as const;
type View = (typeof VIEWS)[number]["value"];

const SORTS: { value: string; label: string; sortBy: TaskSortField; sortOrder: SortOrder }[] = [
  { value: "dueDate:asc", label: "Soonest due", sortBy: "dueDate", sortOrder: "asc" },
  { value: "dueDate:desc", label: "Latest due", sortBy: "dueDate", sortOrder: "desc" },
  { value: "priority:desc", label: "Highest priority", sortBy: "priority", sortOrder: "desc" },
  { value: "createdAt:desc", label: "Newest first", sortBy: "createdAt", sortOrder: "desc" },
  { value: "title:asc", label: "Title A–Z", sortBy: "title", sortOrder: "asc" },
];

const PAGE_SIZE = 10;

export function TasksView() {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const assignable = useAssignableUsers();
  const queryClient = useQueryClient();

  const [view, setView] = useState<View>("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<TaskStatus | "">("");
  const [priority, setPriority] = useState<TaskPriority | "">("");
  const [assignee, setAssignee] = useState("");
  const [sort, setSort] = useState(SORTS[0].value);
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounced(search.trim());

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);

  const sortOption = SORTS.find((option) => option.value === sort) ?? SORTS[0];
  const query: TaskListQuery = {
    page,
    limit: PAGE_SIZE,
    search: debouncedSearch || undefined,
    // Upcoming and overdue only cover open tasks, so a status filter of
    // COMPLETED is not combined with them.
    status: status || undefined,
    priority: priority || undefined,
    assigneeId: admin && assignee ? assignee : undefined,
    due: view || undefined,
    sortBy: sortOption.sortBy,
    sortOrder: sortOption.sortOrder,
  };
  const tasks = useQuery({
    queryKey: [...queryKeys.tasks, "list", query],
    queryFn: () => api.tasks.list(query),
    placeholderData: keepPreviousData,
  });
  useClampedPage(page, setPage, tasks.data?.meta.totalPages);

  const updateStatus = useMutation({
    mutationFn: ({ task, status }: { task: Task; status: TaskStatus }) => api.tasks.update(task.id, { status }),
    onSuccess: async (task) => {
      await invalidateCrm(queryClient);
      toast.success(`"${task.title}" is now ${humanize(task.status).toLowerCase()}`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (task: Task) => api.tasks.remove(task.id),
    onSuccess: async (_, task) => {
      await invalidateCrm(queryClient);
      toast.success(`Task "${task.title}" deleted`);
      setDeleting(null);
    },
  });

  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };
  const filtersActive = Boolean(debouncedSearch || status || priority || assignee || view);

  const columns: Column<Task>[] = [
    {
      header: "Task",
      hideOnMobile: true,
      cell: (task) => (
        <div className="min-w-0 max-w-xs">
          <p className="font-medium text-slate-900">{task.title}</p>
          {task.description && <p className="truncate text-xs text-slate-500">{task.description}</p>}
        </div>
      ),
    },
    {
      header: "Linked to",
      cell: (task) =>
        task.lead ? (
          <Link href={`/leads?open=${task.lead.id}`} className="text-indigo-600 hover:text-indigo-500">
            Lead: {task.lead.name}
          </Link>
        ) : task.deal ? (
          <Link href={`/deals?open=${task.deal.id}`} className="text-indigo-600 hover:text-indigo-500">
            Deal: {task.deal.name}
          </Link>
        ) : (
          <span className="text-slate-400">Not visible to you</span>
        ),
    },
    { header: "Assignee", cell: (task) => task.assignee.name },
    {
      header: "Due",
      cell: (task) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="whitespace-nowrap">{formatDateTime(task.dueDate)}</span>
          {task.isOverdue && <OverdueBadge />}
        </div>
      ),
    },
    { header: "Priority", cell: (task) => <PriorityBadge priority={task.priority} /> },
    {
      header: "Status",
      cell: (task) => (
        <Field label={`Status of ${task.title}`} hideLabel>
          {(props) => (
            <Select
              {...props}
              className="h-8! min-w-36 text-xs"
              value={task.status}
              disabled={updateStatus.isPending && updateStatus.variables?.task.id === task.id}
              onChange={(event) => updateStatus.mutate({ task, status: event.target.value as TaskStatus })}
            >
              {TASK_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Tasks"
        description={admin ? "Tasks across your organization" : "Tasks assigned to you"}
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden />
            New task
          </Button>
        }
      />

      <div role="group" aria-label="Task views" className="mb-4 inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
        {VIEWS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={view === option.value}
            onClick={() => resetPage(setView)(option.value)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              view === option.value ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {view && (
        <p className="-mt-2 mb-4 text-xs text-slate-500">
          {view === "upcoming"
            ? "Open tasks due now or later, soonest first. Completed tasks are excluded."
            : "Open tasks past their due date. Completed tasks are never overdue."}
        </p>
      )}

      <Card>
        <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Search tasks" hideLabel>
            {(props) => (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" aria-hidden />
                <Input
                  {...props}
                  type="search"
                  placeholder="Search titles"
                  className="pl-8"
                  value={search}
                  onChange={(event) => resetPage(setSearch)(event.target.value)}
                />
              </div>
            )}
          </Field>
          <Field label="Status" hideLabel>
            {(props) => (
              <Select {...props} value={status} onChange={(event) => resetPage(setStatus)(event.target.value as TaskStatus | "")}>
                <option value="">All statuses</option>
                {TASK_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Priority" hideLabel>
            {(props) => (
              <Select
                {...props}
                value={priority}
                onChange={(event) => resetPage(setPriority)(event.target.value as TaskPriority | "")}
              >
                <option value="">All priorities</option>
                {TASK_PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {admin && (
            <Field label="Assignee" hideLabel>
              {(props) => (
                <Select {...props} value={assignee} onChange={(event) => resetPage(setAssignee)(event.target.value)}>
                  <option value="">Any assignee</option>
                  {assignable.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <Field label="Sort by" hideLabel>
            {(props) => (
              <Select {...props} value={sort} onChange={(event) => resetPage(setSort)(event.target.value)}>
                {SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    Sort: {option.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        {tasks.isPending ? (
          <Spinner label="Loading tasks" />
        ) : tasks.isError ? (
          <ErrorState error={tasks.error} onRetry={() => void tasks.refetch()} />
        ) : tasks.data.data.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title={filtersActive ? "No tasks match this view" : "No tasks yet"}
            description={filtersActive ? "Try another view or clear the filters." : "Create a task on a lead or deal to plan the next step."}
          />
        ) : (
          <div aria-busy={tasks.isFetching}>
            <DataTable
              caption="Tasks"
              rows={tasks.data.data}
              rowKey={(task) => task.id}
              columns={columns}
              mobileTitle={(task) => task.title}
              actions={(task) => (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditing(task);
                      setFormOpen(true);
                    }}
                    aria-label={`Edit ${task.title}`}
                  >
                    <Pencil className="size-4" aria-hidden />
                    <span className="md:sr-only">Edit</span>
                  </Button>
                  {admin && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => {
                        remove.reset();
                        setDeleting(task);
                      }}
                      aria-label={`Delete ${task.title}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                      <span className="md:sr-only">Delete</span>
                    </Button>
                  )}
                </>
              )}
            />
            <Pagination meta={tasks.data.meta} onPageChange={setPage} label="tasks" />
          </div>
        )}
      </Card>

      <TaskFormDialog open={formOpen} task={editing} onClose={() => setFormOpen(false)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete task?"
        pending={remove.isPending}
        error={remove.error}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      >
        <strong className="font-medium text-slate-900">{deleting?.title}</strong> will be permanently deleted.
      </ConfirmDialog>
    </>
  );
}
