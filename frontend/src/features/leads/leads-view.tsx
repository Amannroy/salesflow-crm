"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { LeadStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Field, Input, Select } from "@/components/ui/fields";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { api, type LeadListQuery } from "@/lib/api";
import { isAdmin, useCurrentUser } from "@/lib/auth";
import { formatDate, humanize } from "@/lib/format";
import { useAssignableUsers, useDebounced, useClampedPage } from "@/lib/hooks";
import { invalidateCrm, queryKeys } from "@/lib/query-keys";
import { LEAD_STATUSES, type Lead, type LeadSortField, type LeadStatus, type SortOrder } from "@/lib/types";
import { ConvertLeadDialog } from "./convert-lead-dialog";
import { LeadDetailDialog } from "./lead-detail-dialog";
import { LeadFormDialog } from "./lead-form-dialog";

const SORTS: { value: string; label: string; sortBy: LeadSortField; sortOrder: SortOrder }[] = [
  { value: "createdAt:desc", label: "Newest first", sortBy: "createdAt", sortOrder: "desc" },
  { value: "createdAt:asc", label: "Oldest first", sortBy: "createdAt", sortOrder: "asc" },
  { value: "updatedAt:desc", label: "Recently updated", sortBy: "updatedAt", sortOrder: "desc" },
  { value: "name:asc", label: "Name A–Z", sortBy: "name", sortOrder: "asc" },
  { value: "company:asc", label: "Company A–Z", sortBy: "company", sortOrder: "asc" },
  { value: "status:asc", label: "Status", sortBy: "status", sortOrder: "asc" },
];

const PAGE_SIZE = 10;

export function LeadsView() {
  const user = useCurrentUser();
  const admin = isAdmin(user);
  const assignable = useAssignableUsers();
  const queryClient = useQueryClient();
  const router = useRouter();
  const openParam = useSearchParams().get("open");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [assignee, setAssignee] = useState(""); // "", "unassigned" or a user id
  const [sort, setSort] = useState(SORTS[0].value);
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounced(search.trim());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Lead | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [converting, setConverting] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState<Lead | null>(null);
  // A record named in the URL (?open=id, e.g. from a notification) opens once;
  // closing it does not navigate, so filters and paging are kept.
  const [dismissedParam, setDismissedParam] = useState<string | null>(null);
  const detailId = selectedId ?? (openParam !== dismissedParam ? openParam : null);

  const sortOption = SORTS.find((option) => option.value === sort) ?? SORTS[0];
  const query: LeadListQuery = {
    page,
    limit: PAGE_SIZE,
    search: debouncedSearch || undefined,
    status: status || undefined,
    assignedUserId: admin && assignee && assignee !== "unassigned" ? assignee : undefined,
    unassigned: admin && assignee === "unassigned" ? true : undefined,
    sortBy: sortOption.sortBy,
    sortOrder: sortOption.sortOrder,
  };
  const leads = useQuery({
    queryKey: [...queryKeys.leads, "list", query],
    queryFn: () => api.leads.list(query),
    placeholderData: keepPreviousData,
  });
  useClampedPage(page, setPage, leads.data?.meta.totalPages);

  const remove = useMutation({
    mutationFn: (lead: Lead) => api.leads.remove(lead.id),
    onSuccess: async (_, lead) => {
      // Close the detail first (also when it came from ?open=) and drop its
      // cached data, so the refetch below cannot show a 404 for it.
      setDeleting(null);
      closeDetail();
      queryClient.removeQueries({ queryKey: [...queryKeys.leads, "detail", lead.id] });
      await invalidateCrm(queryClient);
      toast.success(`Lead "${lead.name}" deleted`);
    },
  });

  const closeDetail = () => {
    setSelectedId(null);
    setDismissedParam(openParam);
  };
  const filtersActive = Boolean(debouncedSearch || status || assignee);

  const columns: Column<Lead>[] = [
    {
      header: "Lead",
      hideOnMobile: true,
      cell: (lead) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900">{lead.name}</p>
          <p className="truncate text-xs text-slate-500">{lead.email}</p>
        </div>
      ),
    },
    { header: "Company", cell: (lead) => lead.company },
    { header: "Status", cell: (lead) => <LeadStatusBadge status={lead.status} /> },
    {
      header: "Assigned to",
      cell: (lead) => lead.assignedUser?.name ?? <span className="text-slate-400">Unassigned</span>,
    },
    { header: "Source", cell: (lead) => lead.source, className: "hidden xl:table-cell" },
    { header: "Created", cell: (lead) => formatDate(lead.createdAt), className: "whitespace-nowrap" },
  ];

  return (
    <>
      <PageHeader
        title="Leads"
        description={admin ? "All leads in your organization" : "Leads assigned to you"}
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden />
            New lead
          </Button>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Search leads" hideLabel>
            {(props) => (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" aria-hidden />
                <Input
                  {...props}
                  type="search"
                  placeholder="Search name, email or company"
                  className="pl-8"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            )}
          </Field>
          <Field label="Status" hideLabel>
            {(props) => (
              <Select
                {...props}
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as LeadStatus | "");
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                {LEAD_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {admin && (
            <Field label="Assigned to" hideLabel>
              {(props) => (
                <Select
                  {...props}
                  value={assignee}
                  onChange={(event) => {
                    setAssignee(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Anyone</option>
                  <option value="unassigned">Unassigned</option>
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
              <Select
                {...props}
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value);
                  setPage(1);
                }}
              >
                {SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    Sort: {option.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        {leads.isPending ? (
          <Spinner label="Loading leads" />
        ) : leads.isError ? (
          <ErrorState error={leads.error} onRetry={() => void leads.refetch()} />
        ) : leads.data.data.length === 0 ? (
          <EmptyState
            icon={Users}
            title={filtersActive ? "No leads match your filters" : "No leads yet"}
            description={
              filtersActive ? "Try a different search or clear the filters." : "Create your first lead to start building the pipeline."
            }
          />
        ) : (
          <div aria-busy={leads.isFetching}>
            <DataTable
              caption="Leads"
              rows={leads.data.data}
              rowKey={(lead) => lead.id}
              columns={columns}
              mobileTitle={(lead) => (
                <>
                  {lead.name}
                  <span className="block text-xs font-normal text-slate-500">{lead.email}</span>
                </>
              )}
              actions={(lead) => (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedId(lead.id)} aria-label={`View ${lead.name}`}>
                    <Eye className="size-4" aria-hidden />
                    <span className="md:sr-only">View</span>
                  </Button>
                  {lead.status !== "CONVERTED" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditing(lead);
                        setFormOpen(true);
                      }}
                      aria-label={`Edit ${lead.name}`}
                    >
                      <Pencil className="size-4" aria-hidden />
                      <span className="md:sr-only">Edit</span>
                    </Button>
                  )}
                  {admin && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => {
                        remove.reset();
                        setDeleting(lead);
                      }}
                      aria-label={`Delete ${lead.name}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                      <span className="md:sr-only">Delete</span>
                    </Button>
                  )}
                </>
              )}
            />
            <Pagination meta={leads.data.meta} onPageChange={setPage} label="leads" />
          </div>
        )}
      </Card>

      <LeadDetailDialog
        leadId={detailId}
        onClose={closeDetail}
        onEdit={(lead) => {
          setEditing(lead);
          setFormOpen(true);
        }}
        onConvert={(lead) => setConverting(lead)}
        onDelete={(lead) => {
          remove.reset();
          setDeleting(lead);
        }}
      />
      <LeadFormDialog open={formOpen} lead={editing} onClose={() => setFormOpen(false)} />
      <ConvertLeadDialog
        lead={converting}
        onClose={() => setConverting(null)}
        onConverted={(dealId) => {
          closeDetail();
          router.push(`/deals?open=${dealId}`);
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete lead?"
        pending={remove.isPending}
        error={remove.error}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      >
        <strong className="font-medium text-slate-900">{deleting?.name}</strong> will be permanently deleted. Leads with
        a deal or tasks cannot be deleted, so their history is kept.
      </ConfirmDialog>
    </>
  );
}
