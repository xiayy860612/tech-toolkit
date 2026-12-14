import { notFound } from "next/navigation";
import { Forbidden } from "@/components/common/forbidden";
import { LoadError } from "@/components/common/load-error";
import { PageHeader } from "@/components/common/page-header";
import { Pager } from "@/components/common/pager";
import { MembersPanel } from "@/components/tenants/members-panel";
import { TenantDetail } from "@/components/tenants/tenant-detail";
import { PAGE_SIZE, listHref, parseListQuery } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { getTenant, listMembers } from "@/lib/service-client/api";
import { readResult, requireSession } from "@/lib/session/current";
import { UUID_RE } from "@/lib/uuid";

export const metadata = { title: "租户详情 · 控制面管理" };

export default async function TenantDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const current = await requireSession();
  if (current.status !== "ok") return null;
  const { me, sid } = current;
  if (!can(me, "TENANT_READ")) return <Forbidden what="租户" />;

  const { page } = parseListQuery(await searchParams, [], "mpage");
  const tenant = await readResult(await getTenant(sid, id));
  if (tenant.error !== undefined) return <LoadError message={tenant.error} />;
  const members = await readResult(await listMembers(sid, id, { page, size: PAGE_SIZE }));
  return (
    <>
      <PageHeader title={tenant.data.name} description={tenant.data.slug} />
      <div className="space-y-8">
        <TenantDetail tenant={tenant.data} />
        {members.error !== undefined ? (
          <LoadError message={members.error} />
        ) : (
          <>
            <MembersPanel tenantId={id} members={members.data.items} />
            <Pager page={members.data.page} size={members.data.size} total={members.data.total} hrefFor={(p) => listHref(`/tenants/${id}`, {}, p, "mpage")} />
          </>
        )}
      </div>
    </>
  );
}
