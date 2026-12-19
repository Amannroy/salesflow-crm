"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  Wallet,
  RefreshCw,
  Trophy,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { ErrorState, Spinner } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, formatMoney, humanize } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { DEAL_STAGES, LEAD_STATUSES } from "@/lib/types";
import { BarList, StatCard } from "./charts";

export function DashboardView() {
  const summary = useQuery({ queryKey: queryKeys.dashboard, queryFn: api.dashboard.summary });

  if (summary.isPending) return <Spinner label="Loading dashboard" />;
  if (summary.isError) return <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />;

  const { leads, deals, tasks, scope, generatedAt } = summary.data;
  const organization = scope === "ORGANIZATION";

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          <>
            {organization ? "Organization-wide metrics" : "Metrics for records assigned to you"} · Updated{" "}
            {formatDateTime(generatedAt)}
          </>
        }
        actions={
          <Button variant="secondary" onClick={() => void summary.refetch()} loading={summary.isFetching}>
            {!summary.isFetching && <RefreshCw className="size-4" aria-hidden />}
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard testId="stat-total-leads" label="Total leads" value={leads.total} icon={Users} detail={`${leads.byStatus.QUALIFIED} qualified`} />
        <StatCard testId="stat-active-deals" label="Active deals" value={deals.active} icon={Briefcase} detail="Prospecting, proposal or negotiation" />
        <StatCard testId="stat-won-deals" label="Won deals" value={deals.won} icon={Trophy} detail={`${deals.lost} lost`} />
        <StatCard testId="stat-pipeline-value" label="Active pipeline value" value={formatMoney(deals.activePipelineValue)} icon={Wallet} detail="Sum of active deal values" />
        <StatCard testId="stat-won-value" label="Won deal value" value={formatMoney(deals.wonValue)} icon={Trophy} detail="Sum of won deal values" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Leads by status" description={`${leads.total} lead${leads.total === 1 ? "" : "s"} in total`} />
          <div className="p-5">
            {leads.total === 0 ? (
              <EmptyChart text="No leads yet." href="/leads" cta="Add a lead" />
            ) : (
              <BarList
                label="Lead count by status"
                data={LEAD_STATUSES.map((status) => ({ key: status, label: humanize(status), value: leads.byStatus[status] }))}
              />
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Deal pipeline by stage" description="Number of deals and their total value" />
          <div className="p-5">
            {deals.total === 0 ? (
              <EmptyChart text="No deals yet." href="/deals" cta="Create a deal" />
            ) : (
              <BarList
                label="Deal count and value by stage"
                data={DEAL_STAGES.map((stage) => ({
                  key: stage,
                  label: humanize(stage),
                  value: deals.byStage[stage].count,
                  extra: formatMoney(deals.byStage[stage].value),
                }))}
              />
            )}
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Tasks"
          description={`Upcoming means not completed and due within the next ${tasks.upcomingWindowDays} days; completed tasks are never overdue.`}
          action={
            <Link href="/tasks" className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
              View tasks
            </Link>
          }
        />
        <div className="grid grid-cols-2 divide-slate-100 sm:grid-cols-4 sm:divide-x">
          <TaskMetric testId="stat-tasks-pending" icon={CircleDashed} label="Pending" value={tasks.pending} tone="text-slate-600" />
          <TaskMetric testId="stat-tasks-upcoming" icon={CalendarClock} label="Upcoming" value={tasks.upcoming} tone="text-sky-600" />
          <TaskMetric testId="stat-tasks-overdue" icon={AlertTriangle} label="Overdue" value={tasks.overdue} tone="text-red-600" />
          <TaskMetric testId="stat-tasks-completed" icon={CheckCircle2} label="Completed" value={tasks.completed} tone="text-emerald-600" />
        </div>
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          {tasks.total} task{tasks.total === 1 ? "" : "s"} in total, {tasks.inProgress} in progress.
        </p>
      </Card>
    </>
  );
}

function TaskMetric({
  icon: Icon,
  label,
  value,
  tone,
  testId,
}: {
  icon: typeof CircleDashed;
  label: string;
  value: number;
  tone: string;
  testId: string;
}) {
  return (
    <div className="px-5 py-4" data-testid={testId}>
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Icon className={`size-4 ${tone}`} aria-hidden />
        {label}
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900" data-testid={`${testId}-value`}>
        {value}
      </p>
    </div>
  );
}

function EmptyChart({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div className="flex flex-col items-center py-8 text-center text-sm text-slate-500">
      {text}
      <Link href={href} className="mt-2 font-medium text-indigo-600 hover:text-indigo-500">
        {cta}
      </Link>
    </div>
  );
}
