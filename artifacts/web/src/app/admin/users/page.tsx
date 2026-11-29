"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Search, Users } from "lucide-react";
import { useAdminListUsers, type UserRole } from "@workspace/api-client-react";
import { PageHeader, Pill, Empty, ErrorState, FilterChips, ResponsiveTable, TableSkeleton, field } from "@/components/org/kit";

const ROLE_TONE: Record<string, string> = { patient: "red", org_admin: "sun", org_staff: "sky", super_admin: "plum" };

export default function AdminUsersPage() {
  const q = useAdminListUsers();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<UserRole | "all">("all");
  const list = useMemo(() => (q.data ?? []).filter((u) => (role === "all" || u.role === role) && `${u.name} ${u.email} ${u.pulseId ?? ""} ${u.organizationName ?? ""}`.toLowerCase().includes(search.toLowerCase())), [q.data, role, search]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    (q.data ?? []).forEach((u) => { c[u.role] = (c[u.role] ?? 0) + 1; });
    return c;
  }, [q.data]);

  return (
    <div>
      <PageHeader title="Users" sub={q.data ? `${q.data.length} accounts` : undefined} />
      <div className="mb-4 space-y-3">
        <div className="relative"><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" /><input type="search" aria-label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" className={`${field} pl-10`} data-testid="input-search" /></div>
        <FilterChips<UserRole | "all"> value={role} onChange={setRole} options={(["all", "patient", "org_admin", "org_staff", "super_admin"] as const).map((r) => ({ value: r, label: r === "all" ? "All" : r.replace("_", " "), count: r === "all" ? undefined : counts[r] ?? 0 }))} />
      </div>
      {q.isLoading ? <TableSkeleton rows={8} /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : list.length === 0 ? <Empty icon={Users} title="No matches" /> : (
        <ResponsiveTable
          rows={list}
          rowKey={(u) => u.id}
          rowTestId={(u) => `row-user-${u.id}`}
          cardTitle={(u) => (
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-medium text-ink">{u.name}</div><div className="truncate text-[13px] text-ink-3">{u.email}</div></div>
              <Pill tone={ROLE_TONE[u.role]}>{u.role.replace("_", " ")}</Pill>
            </div>
          )}
          columns={[
            { key: "name", header: "Name", hideOnCard: true, cell: (u) => <div className="min-w-0"><div className="truncate font-medium text-ink">{u.name}</div><div className="truncate text-[12px] text-ink-3">{u.email}</div></div> },
            { key: "role", header: "Role", hideOnCard: true, cell: (u) => <span className="inline-flex flex-wrap items-center gap-1"><Pill tone={ROLE_TONE[u.role]}>{u.role.replace("_", " ")}</Pill>{u.staffTitle && <span className="text-[12px] text-ink-3">{u.staffTitle}</span>}</span> },
            { key: "org", header: "Organization / ID", cell: (u) => u.organizationName ? <span className="text-ink-2">{u.organizationName}</span> : <span className="font-mono text-[12px] text-brand-ink">{u.pulseId ?? "—"}</span> },
            { key: "status", header: "Status", cell: (u) => <span className="inline-flex flex-wrap gap-1">{u.active === false ? <Pill>inactive</Pill> : <Pill tone="mint">active</Pill>}{u.role === "patient" && !u.onboardingComplete && <Pill tone="sun">onboarding</Pill>}</span> },
            { key: "joined", header: "Joined", hideOnCard: true, className: "whitespace-nowrap", cell: (u) => <span className="text-ink-3">{format(new Date(u.createdAt), "d MMM yyyy")}</span> },
          ]}
        />
      )}
    </div>
  );
}
