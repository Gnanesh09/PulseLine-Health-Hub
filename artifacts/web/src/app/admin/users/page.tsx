"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Search, Users } from "lucide-react";
import { useAdminListUsers, type UserRole } from "@workspace/api-client-react";
import { PageHeader, Pill, Empty, Skel, ErrorState, field } from "@/components/org/kit";
import { cn } from "@/lib/utils";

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
      <PageHeader eyebrow="People" title="All users" sub={`${q.data?.length ?? 0} accounts across patients, organizations and admins.`} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, PulseLine ID" className={`${field} pl-9`} data-testid="input-search" /></div>
        <div className="flex flex-wrap gap-1">
          {(["all", "patient", "org_admin", "org_staff", "super_admin"] as const).map((r) => (
            <button key={r} onClick={() => setRole(r)} data-testid={`filter-${r}`} className={cn("rounded-full border px-3 py-1.5 text-xs", role === r ? "border-[#f53b2a] bg-[#fff0ea] text-[#c4271a]" : "border-[#efd9cd] bg-white")}>
              {r.replace("_", " ")} {r !== "all" && <span className="text-muted-foreground">{counts[r] ?? 0}</span>}
            </button>
          ))}
        </div>
      </div>
      {q.isLoading ? <Skel className="h-96" /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : list.length === 0 ? <Empty icon={Users} title="No users match" /> : (
        <div className="overflow-x-auto rounded-[20px] border border-[#f1e3da] bg-white">
          <table className="w-full text-sm">
            <thead className="bg-[#fbf5f1] text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
              <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Organization / ID</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Joined</th></tr>
            </thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id} className="border-t border-[#f6ece6] hover:bg-[#fffaf7]" data-testid={`row-user-${u.id}`}>
                  <td className="px-4 py-3"><div className="font-medium">{u.name}</div><div className="text-xs text-muted-foreground">{u.email}</div></td>
                  <td className="px-4 py-3"><Pill tone={ROLE_TONE[u.role]}>{u.role.replace("_", " ")}</Pill>{u.staffTitle && <span className="ml-1 text-xs text-muted-foreground">{u.staffTitle}</span>}</td>
                  <td className="px-4 py-3 text-xs">{u.organizationName ?? <span className="font-mono text-[#c4271a]">{u.pulseId ?? "—"}</span>}</td>
                  <td className="px-4 py-3">{u.active === false ? <Pill>inactive</Pill> : <Pill tone="mint">active</Pill>}{u.role === "patient" && !u.onboardingComplete && <Pill tone="sun" className="ml-1">onboarding</Pill>}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{format(new Date(u.createdAt), "d MMM yyyy")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
