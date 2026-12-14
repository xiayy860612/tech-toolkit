import { Forbidden } from "@/components/common/forbidden";
import { FilterBar } from "@/components/common/filter-bar";
import { LoadError } from "@/components/common/load-error";
import { PageHeader } from "@/components/common/page-header";
import { Pager } from "@/components/common/pager";
import { CreateUserDialog } from "@/components/users/user-dialogs";
import { UsersTable } from "@/components/users/users-table";
import { PAGE_SIZE, listHref, parseListQuery } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { listUsers } from "@/lib/service-client/api";
import { readResult, requireSession } from "@/lib/session/current";

export const metadata = { title: "用户 · 控制面管理" };

const STATUSES = [
  { value: "ACTIVE", label: "启用" },
  { value: "DISABLED", label: "已停用" },
];

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await requireSession();
  if (current.status !== "ok") return null;
  const { me, sid } = current;
  if (!can(me, "USER_READ")) return <Forbidden what="用户" />;

  const query = parseListQuery(await searchParams, STATUSES.map((s) => s.value));
  const result = await readResult(await listUsers(sid, { q: query.q, status: query.status, page: query.page, size: PAGE_SIZE }));
  return (
    <>
      <PageHeader
        title="用户"
        description="管理平台用户及其平台角色"
        actions={can(me, "USER_WRITE") ? <CreateUserDialog canAssignRoles={can(me, "ROLE_ASSIGN")} /> : undefined}
      />
      <div className="space-y-4">
        <FilterBar q={query.q} status={query.status} statuses={STATUSES} placeholder="用户名、邮箱或显示名" />
        {result.error !== undefined ? (
          <LoadError message={result.error} />
        ) : (
          <>
            <UsersTable users={result.data.items} />
            <Pager page={result.data.page} size={result.data.size} total={result.data.total} hrefFor={(p) => listHref("/users", query, p)} />
          </>
        )}
      </div>
    </>
  );
}
