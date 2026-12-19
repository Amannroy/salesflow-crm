import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** KPI tile: a label, one headline number and optional supporting text. */
export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  testId,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  icon: LucideIcon;
  testId?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <Icon className="size-4 text-slate-400" aria-hidden />
      </div>
      <p className="mt-2 truncate text-2xl font-semibold tracking-tight text-slate-900" data-testid={testId && `${testId}-value`}>
        {value}
      </p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </div>
  );
}

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  /** Text shown after the count, e.g. a formatted amount. */
  extra?: string;
}

/**
 * Horizontal single-series bar list. One hue (magnitude, not identity), the
 * label and exact value are printed next to every bar, so the list doubles as
 * its own data table; the bar adds a hover title. Bars are scaled to the
 * largest value; a zero value shows an empty track.
 */
export function BarList({ data, label }: { data: BarDatum[]; label: string }) {
  const max = Math.max(...data.map((d) => d.value), 0);
  return (
    <ul className="space-y-3" aria-label={label}>
      {data.map((d) => {
        const width = max === 0 ? 0 : Math.max((d.value / max) * 100, d.value > 0 ? 2 : 0);
        return (
          <li key={d.key} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[8rem_1fr_auto]">
            <span className="truncate text-slate-600">{d.label}</span>
            <span className="h-2.5 rounded-full bg-slate-100" title={`${d.label}: ${d.value}${d.extra ? ` · ${d.extra}` : ""}`}>
              <span
                className="block h-full rounded-full bg-indigo-500 transition-[width] duration-300"
                style={{ width: `${width}%` }}
              />
            </span>
            <span className="whitespace-nowrap text-right tabular-nums text-slate-900">
              <span className="font-medium">{d.value}</span>
              {d.extra && <span className="ml-2 text-xs text-slate-500">{d.extra}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
