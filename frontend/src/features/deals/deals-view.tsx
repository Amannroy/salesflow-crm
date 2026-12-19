"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Columns3, Eye, List, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DealStageBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Field, Input, Select } from "@/components/ui/fields";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { api, type DealListQuery } from "@/lib/api";
import { isAdmin, useCurrentUser } from "@/lib/auth";
import { MONEY_PATTERN, formatCalendarDate, formatMoney, humanize } from "@/lib/format";
import { useAssignableUsers, useDebounced, useClampedPage } from "@/lib/hooks";
import { invalidateCrm, queryKeys } from "@/lib/query-keys";
import { DEAL_STAGES, type Deal, type DealSortField, type DealStage, type SortOrder } from "@/lib/types";
import { DealDetailDialog } from "./deal-detail-dialog";
import { DealFormDialog } from "./deal-form-dialog";
import { PipelineBoard } from "./pipeline-board";

const SORTS: { value: string; label: string; sortBy: DealSortField; sortOrder: SortOrder }[] = [
  { value: "createdAt:desc", label: "Newest first", sortBy: "createdAt", sortOrder: "desc" },
  { value: "value:desc", label: "Value (high to low)", sortBy: "value", sortOrder: "desc" },
  { value: "value:asc", label: "Value (low to high)", sortBy: "value", sortOrder: "asc" },
  { value: "expectedClosingDate:asc", label: "Closing soonest", sortBy: "expectedClosingDate", sortOrder: "asc" },
  { value: "name:asc", label: "Name A–Z", sortBy: "name", sortOrder: "asc" },
  { value: "updatedAt:desc", label: "Recently updated", sortBy: "updatedAt", sortOrder: "desc" },
];

const PAGE_SIZE = 10;
/** The board shows up to this many deals matching the filters. */
const BOARD_LIMIT = 100;

export function DealsView() {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const assignable = useAssignableUsers();
  const queryClient = useQueryClient();
  const openParam = useSearchParams().get("open");

  const [layout, setLayout] = useState<"table" | "board">("table");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState<DealStage | "">("");
  const [owner, setOwner] = useState("");
  const [minValue, setMinValue] = useState("");
  const [maxValue, setMaxValue] = useState("");
  const [closingFrom, setClosingFrom] = useState("");
  const [closingTo, setClosingTo] = useState("");
  const [sort, setSort] = useState(SORTS[0].value);
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounced(search.trim());
  const debouncedMin = useDebounced(minValue.trim());
  const debouncedMax = useDebounced(maxValue.trim());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Deal | null>(null);
  const [deleting, setDeleting] = useState<Deal | null>(null);
  // A record named in the URL (?open=id, e.g. from a notification) opens once;
  // closing it does not navigate, so filters and paging are kept.
  const [dismissedParam, setDismissedParam] = useState<string | null>(null);
  const detailId = selectedId ?? (openParam !== dismissedParam ? openParam : null);

  const minInvalid = debouncedMin !== "" && !MONEY_PATTERN.test(debouncedMin);
  const maxInvalid = debouncedMax !== "" && !MONEY_PATTERN.test(debouncedMax);
  const sortOption = SORTS.find((option) => option.value === sort) ?? SORTS[0];
  const board = layout === "board";
  const query: DealListQuery = {
    page: board ? 1 : page,
    limit: board ? BOARD_LIMIT : PAGE_SIZE,
    search: debouncedSearch || undefined,
    stage: stage || undefined,
    ownerId: admin && owner ? owner : undefined,
    minValue: debouncedMin && !minInvalid ? debouncedMin : undefined,
    maxValue: debouncedMax && !maxInvalid ? debouncedMax : undefined,
    closingFrom: closingFrom || undefined,
    closingTo: closingTo || undefined,
    sortBy: sortOption.sortBy,
    sortOrder: sortOption.sortOrder,
  };
  const deals = useQuery({
    queryKey: [...queryKeys.deals, "list", query],
    queryFn: () => api.deals.list(query),
    placeholderData: keepPreviousData,
  });
  useClampedPage(page, setPage, deals.data?.meta.totalPages);

  const remove = useMutation({
    mutationFn: (deal: Deal) => api.deals.remove(deal.id),
    onSuccess: async (_, deal) => {
      // Close the detail first (also when it came from ?open=) and drop its
      // cached data, so the refetch below cannot show a 404 for it.
      setDeleting(null);
      closeDetail();
      queryClient.removeQueries({ queryKey: [...queryKeys.deals, "detail", deal.id] });
      queryClient.removeQueries({ queryKey: [...queryKeys.deals, "history", deal.id] });
      await invalidateCrm(queryClient);
      toast.success(`Deal "${deal.name}" deleted`);
    },
  });

  const closeDetail = () => {
    setSelectedId(null);
    setDismissedParam(openParam);
  };
  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };
  const filtersActive = Boolean(
    debouncedSearch || stage || owner || debouncedMin || debouncedMax || closingFrom || closingTo,
  );

  const columns: Column<Deal>[] = [
    {
      header: "Deal",
      hideOnMobile: true,
      cell: (deal) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900">{deal.name}</p>
          {deal.lead && <p className="truncate text-xs text-slate-500">From lead: {deal.lead.name}</p>}
        </div>
      ),
    },
    { header: "Value", cell: (deal) => <span className="font-medium tabular-nums text-slate-900">{formatMoney(deal.value)}</span>, className: "whitespace-nowrap" },
    { header: "Stage", cell: (deal) => <DealStageBadge stage={deal.stage} /> },
    { header: "Owner", cell: (deal) => deal.owner.name },
    { header: "Expected close", cell: (deal) => formatCalendarDate(deal.expectedClosingDate), className: "whitespace-nowrap" },
  ];

  return (
    <>
      <PageHeader
        title="Deals"
        description={admin ? "All deals in your organization" : "Deals you own"}
        actions={
          <>
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 shadow-sm" role="group" aria-label="Layout">
              {(
                [
                  ["table", "Table", List],
                  ["board", "Pipeline", Columns3],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={layout === value}
                  onClick={() => setLayout(value)}
                  className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-sm font-medium ${layout === value ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:text-slate-900"}`}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden />
              New deal
            </Button>
          </>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Search deals" hideLabel>
            {(props) => (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" aria-hidden />
                <Input
                  {...props}
                  type="search"
                  placeholder="Search deal names"
                  className="pl-8"
                  value={search}
                  onChange={(event) => resetPage(setSearch)(event.target.value)}
                />
              </div>
            )}
          </Field>
          <Field label="Stage" hideLabel>
            {(props) => (
              <Select {...props} value={stage} onChange={(event) => resetPage(setStage)(event.target.value as DealStage | "")}>
                <option value="">All stages</option>
                {DEAL_STAGES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {admin && (
            <Field label="Owner" hideLabel>
              {(props) => (
                <Select {...props} value={owner} onChange={(event) => resetPage(setOwner)(event.target.value)}>
                  <option value="">Any owner</option>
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
          <Field label="Minimum value" error={minInvalid ? "Use a number like 1000 or 1000.50" : undefined}>
            {(props) => (
              <Input {...props} inputMode="decimal" placeholder="Any" value={minValue} onChange={(event) => resetPage(setMinValue)(event.target.value)} />
            )}
          </Field>
          <Field label="Maximum value" error={maxInvalid ? "Use a number like 50000" : undefined}>
            {(props) => (
              <Input {...props} inputMode="decimal" placeholder="Any" value={maxValue} onChange={(event) => resetPage(setMaxValue)(event.target.value)} />
            )}
          </Field>
          <Field label="Closing from">
            {(props) => (
              <Input {...props} type="date" value={closingFrom} onChange={(event) => resetPage(setClosingFrom)(event.target.value)} />
            )}
          </Field>
          <Field label="Closing to">
            {(props) => (
              <Input {...props} type="date" value={closingTo} onChange={(event) => resetPage(setClosingTo)(event.target.value)} />
            )}
          </Field>
        </div>

        {deals.isPending ? (
          <Spinner label="Loading deals" />
        ) : deals.isError ? (
          <ErrorState error={deals.error} onRetry={() => void deals.refetch()} />
        ) : deals.data.data.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title={filtersActive ? "No deals match your filters" : "No deals yet"}
            description={filtersActive ? "Try different filters." : "Create a deal or convert a qualified lead."}
          />
        ) : board ? (
          <div aria-busy={deals.isFetching}>
            {deals.data.meta.total > BOARD_LIMIT && (
              <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
                Showing the first {BOARD_LIMIT} of {deals.data.meta.total} deals. Use the filters or the table view to see the rest.
              </p>
            )}
            <PipelineBoard deals={deals.data.data} onOpen={setSelectedId} />
          </div>
        ) : (
          <div aria-busy={deals.isFetching}>
            <DataTable
              caption="Deals"
              rows={deals.data.data}
              rowKey={(deal) => deal.id}
              columns={columns}
              mobileTitle={(deal) => deal.name}
              actions={(deal) => (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedId(deal.id)} aria-label={`View ${deal.name}`}>
                    <Eye className="size-4" aria-hidden />
                    <span className="md:sr-only">View</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditing(deal);
                      setFormOpen(true);
                    }}
                    aria-label={`Edit ${deal.name}`}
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
                        setDeleting(deal);
                      }}
                      aria-label={`Delete ${deal.name}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                      <span className="md:sr-only">Delete</span>
                    </Button>
                  )}
                </>
              )}
            />
            <Pagination meta={deals.data.meta} onPageChange={setPage} label="deals" />
          </div>
        )}
      </Card>

      <DealDetailDialog
        dealId={detailId}
        onClose={closeDetail}
        onEdit={(deal) => {
          setEditing(deal);
          setFormOpen(true);
        }}
        onDelete={(deal) => {
          remove.reset();
          setDeleting(deal);
        }}
      />
      <DealFormDialog
        open={formOpen}
        deal={editing}
        onClose={() => setFormOpen(false)}
        onCreated={(deal) => setSelectedId(deal.id)}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete deal?"
        pending={remove.isPending}
        error={remove.error}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      >
        <strong className="font-medium text-slate-900">{deleting?.name}</strong> will be permanently deleted. Deals with
        stage history or tasks cannot be deleted, so their history is kept.
      </ConfirmDialog>
    </>
  );
}
