"use client";

import { LogOut } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, DetailItem, PageHeader } from "@/components/ui/card";
import { isAdmin, useCurrentUser, useLogout } from "@/lib/auth";
import { formatDate, humanize } from "@/lib/format";

export function ProfileView() {
  const user = useCurrentUser();
  const logout = useLogout();
  return (
    <>
      <PageHeader title="Your profile" description="Your account as returned by the SalesFlow API." />
      <Card className="max-w-2xl">
        <div className="flex items-center gap-4 border-b border-slate-100 p-5">
          <span className="flex size-12 items-center justify-center rounded-full bg-slate-800 text-base font-semibold text-white">
            {user.name
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join("")}
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-sm text-slate-500">{user.email}</p>
          </div>
        </div>
        <dl className="grid gap-4 p-5 sm:grid-cols-2">
          <DetailItem label="Role">
            <Badge tone={isAdmin(user) ? "indigo" : "slate"}>{humanize(user.role)}</Badge>
          </DetailItem>
          <DetailItem label="Access">
            {isAdmin(user)
              ? "All leads, deals and tasks in the organization"
              : "Only leads, deals and tasks assigned to you"}
          </DetailItem>
          <DetailItem label="Member since">{formatDate(user.createdAt)}</DetailItem>
        </dl>
        <div className="border-t border-slate-100 p-5">
          <Button variant="secondary" onClick={logout}>
            <LogOut className="size-4" aria-hidden />
            Sign out
          </Button>
        </div>
      </Card>
    </>
  );
}
