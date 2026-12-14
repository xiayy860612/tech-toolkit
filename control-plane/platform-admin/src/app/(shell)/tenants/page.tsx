import { Forbidden } from "@/components/common/forbidden";
import { FilterBar } from "@/components/common/filter-bar";
import { LoadError } from "@/components/common/load-error";
import { PageHeader } from "@/components/common/page-header";
import { Pager } from "@/components/common/pager";
import { CreateTenantDialog } from "@/components/tenants/tenant-dialogs";
import { TenantsTable } from "@/components/tenants/tenants-table";
import { PAGE_SIZE, listHref, parseListQuery } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { listTenants } from "@/lib/service-client/api";
import { readResult, requireSession } from "@/lib/session/current";

export const metadata = { title: "租户 · 控制面管理" };

const STATUSES = [
  { value: "ACTIVE", label: "启用" },
  { value: "SUSPENDED", label: "已停用" },
];

export default async function TenantsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await requireSession();
  if (current.status !== "ok") return null;
  const { me, sid } = current;
  if (!can(me, "TENANT_READ")) return <Forbidden what="租户" />;

  const query = parseListQuery(await searchParams, STATUSES.map((s) => s.value));
  const result = await readResult(await listTenants(sid, { q: query.q, status: query.status, page: query.page, size: PAGE_SIZE }));
  return (
    <>
      <PageHeader title="租户" description="租户目录与成员关系" actions={can(me, "TENANT_WRITE") ? <CreateTenantDialog /> : undefined} />
      <div className="space-y-4">
        <FilterBar q={query.q} status={query.status} statuses={STATUSES} placeholder="名称或 slug" />
        {result.error !== undefined ? (
          <LoadError message={result.error} />
        ) : (
          <>
            <TenantsTable tenants={result.data.items} />
            <Pager page={result.data.page} size={result.data.size} total={result.data.total} hrefFor={(p) => listHref("/tenants", query, p)} />
          </>
        )}
      </div>
    </>
  );
}
