import type { ReactNode } from "react";

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  /** Leave out of the stacked mobile card (e.g. a column already in the title). */
  hideOnMobile?: boolean;
}

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  /** Title of each mobile card. */
  mobileTitle: (row: T) => ReactNode;
  actions?: (row: T) => ReactNode;
  caption: string;
}

/**
 * A table on medium screens and up; a list of cards on phones, so pages never
 * scroll sideways.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  mobileTitle,
  actions,
  caption,
}: DataTableProps<T>) {
  return (
    <>
      <div className="relative hidden overflow-x-auto md:block">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-slate-50">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.header}
                  scope="col"
                  className={`px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 ${column.className ?? ""}`}
                >
                  {column.header}
                </th>
              ))}
              {actions && (
                <th scope="col" className="px-4 py-2.5 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="hover:bg-slate-50/70">
                {columns.map((column) => (
                  <td key={column.header} className={`px-4 py-3 align-middle text-slate-700 ${column.className ?? ""}`}>
                    {column.cell(row)}
                  </td>
                ))}
                {actions && (
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">{actions(row)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-slate-100 md:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} className="px-4 py-3">
            <div className="min-w-0 text-sm font-medium text-slate-900">{mobileTitle(row)}</div>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
              {columns
                .filter((column) => !column.hideOnMobile)
                .map((column) => (
                  <div key={column.header} className="min-w-0">
                    <dt className="text-xs text-slate-500">{column.header}</dt>
                    <dd className="mt-0.5 break-words text-sm text-slate-700">{column.cell(row)}</dd>
                  </div>
                ))}
            </dl>
            {actions && <div className="mt-3 flex flex-wrap gap-2">{actions(row)}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}
