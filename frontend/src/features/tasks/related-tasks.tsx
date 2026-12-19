"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { OverdueBadge, PriorityBadge, TaskStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { TaskFormDialog, type TaskLinkPreset } from "./task-form-dialog";

/** Tasks on one lead or deal, shown in its detail view, with "Add task". */
export function RelatedTasks({ link }: { link: TaskLinkPreset }) {
  const [creating, setCreating] = useState(false);
  const query = { leadId: link.leadId, dealId: link.dealId, limit: 50, sortBy: "dueDate" as const, sortOrder: "asc" as const };
  const tasks = useQuery({
    queryKey: [...queryKeys.tasks, "related", query],
    queryFn: () => api.tasks.list(query),
  });

  return (
    <section aria-labelledby="related-tasks-title">
      <div className="mb-2 flex items-center justify-between">
        <h4 id="related-tasks-title" className="text-sm font-semibold text-slate-900">
          Tasks
        </h4>
        <Button variant="secondary" size="sm" onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden />
          Add task
        </Button>
      </div>
      {tasks.isPending ? (
        <Spinner label="Loading tasks" />
      ) : tasks.isError ? (
        <p className="text-sm text-red-600">Couldn&apos;t load tasks.</p>
      ) : tasks.data.data.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
          No tasks you can see on this record.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {tasks.data.data.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1 font-medium text-slate-900">{task.title}</span>
              <span className="text-xs text-slate-500">{formatDateTime(task.dueDate)}</span>
              {task.isOverdue && <OverdueBadge />}
              <PriorityBadge priority={task.priority} />
              <TaskStatusBadge status={task.status} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-slate-500">
        Manage all tasks on the{" "}
        <Link href="/tasks" className="font-medium text-indigo-600 hover:text-indigo-500">
          Tasks page
        </Link>
        .
      </p>
      <TaskFormDialog open={creating} task={null} preset={link} onClose={() => setCreating(false)} />
    </section>
  );
}
