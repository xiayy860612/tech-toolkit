import { notFound } from "next/navigation";
import { Forbidden } from "@/components/common/forbidden";
import { LoadError } from "@/components/common/load-error";
import { PageHeader } from "@/components/common/page-header";
import { UserDetail } from "@/components/users/user-detail";
import { can } from "@/lib/permissions";
import { getUser, listUserTenants } from "@/lib/service-client/api";
import { readResult, requireSession } from "@/lib/session/current";
import { UUID_RE } from "@/lib/uuid";

export const metadata = { title: "用户详情 · 控制面管理" };

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const current = await requireSession();
  if (current.status !== "ok") return null;
  const { me, sid } = current;
  if (!can(me, "USER_READ")) return <Forbidden what="用户" />;

  const user = await readResult(await getUser(sid, id));
  if (user.error !== undefined) return <LoadError message={user.error} />;
  const tenants = can(me, "TENANT_READ") ? await readResult(await listUserTenants(sid, id)) : null;
  return (
    <>
      <PageHeader title={user.data.displayName} description={`@${user.data.username}`} />
      {tenants?.error !== undefined && <LoadError message={tenants.error} />}
      <UserDetail user={user.data} tenants={tenants && tenants.error === undefined ? tenants.data : null} />
    </>
  );
}
