import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { humanize } from "@/lib/format";
import type { DealStage, LeadStatus, TaskPriority, TaskStatus } from "@/lib/types";

type Tone = "slate" | "blue" | "indigo" | "violet" | "amber" | "green" | "red";

const tones: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-500/20",
  blue: "bg-sky-50 text-sky-700 ring-sky-600/20",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
  violet: "bg-violet-50 text-violet-700 ring-violet-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/25",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/20",
};

export function Badge({ tone = "slate", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

const leadTone: Record<LeadStatus, Tone> = {
  NEW: "blue",
  CONTACTED: "violet",
  QUALIFIED: "indigo",
  CONVERTED: "green",
  LOST: "red",
};

const stageTone: Record<DealStage, Tone> = {
  PROSPECTING: "slate",
  PROPOSAL: "blue",
  NEGOTIATION: "amber",
  WON: "green",
  LOST: "red",
};

const taskStatusTone: Record<TaskStatus, Tone> = {
  PENDING: "slate",
  IN_PROGRESS: "blue",
  COMPLETED: "green",
};

const priorityTone: Record<TaskPriority, Tone> = {
  LOW: "slate",
  MEDIUM: "amber",
  HIGH: "red",
};

export const LeadStatusBadge = ({ status }: { status: LeadStatus }) => (
  <Badge tone={leadTone[status]}>{humanize(status)}</Badge>
);

export const DealStageBadge = ({ stage }: { stage: DealStage }) => (
  <Badge tone={stageTone[stage]}>{humanize(stage)}</Badge>
);

export const TaskStatusBadge = ({ status }: { status: TaskStatus }) => (
  <Badge tone={taskStatusTone[status]}>{humanize(status)}</Badge>
);

const priorityBars: Record<TaskPriority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

/** Priority with a three-step indicator, so it does not rely on colour alone. */
export const PriorityBadge = ({ priority }: { priority: TaskPriority }) => (
  <Badge tone={priorityTone[priority]}>
    <span className="flex items-end gap-px" aria-hidden>
      {[1, 2, 3].map((step) => (
        <span
          key={step}
          className={`w-0.5 rounded-sm ${step <= priorityBars[priority] ? "bg-current" : "bg-current/25"}`}
          style={{ height: 3 + step * 2 }}
        />
      ))}
    </span>
    {humanize(priority)}
  </Badge>
);

export const OverdueBadge = () => (
  <Badge tone="red">
    <AlertTriangle className="size-3" aria-hidden />
    Overdue
  </Badge>
);
