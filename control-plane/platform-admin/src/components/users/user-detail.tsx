import Link from "next/link";
import { StatusBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS } from "@/lib/permissions";
import type { components } from "@/lib/service-client/types.generated";
import { fmtDate } from "./users-table";
import { UserActions } from "./user-actions";

type User = components["schemas"]["User"];
type Tenant = components["schemas"]["Tenant"];

/** 用户详情：资料、平台角色与所属租户（tenants 为 null 表示当前用户无 TENANT_READ，不显示该区块） */
export function UserDetail({ user, tenants }: { user: User; tenants: Tenant[] | null }) {
  return (
    <div className="space-y-8">
      <section aria-labelledby="user-info" className="space-y-4 rounded-[var(--radius)] border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="user-info" className="text-lg font-semibold">
            基本信息
          </h2>
          <UserActions user={user} />
        </div>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-3 text-sm">
          <dt className="text-muted">用户名</dt>
          <dd>{user.username}</dd>
          <dt className="text-muted">显示名</dt>
          <dd>{user.displayName}</dd>
          <dt className="text-muted">邮箱</dt>
          <dd>{user.email}</dd>
          <dt className="text-muted">状态</dt>
          <dd>
            <StatusBadge status={user.status} />
          </dd>
          <dt className="text-muted">平台角色</dt>
          <dd className="flex flex-wrap gap-1">
            {user.platformRoles.length === 0 ? <span className="text-muted">无</span> : user.platformRoles.map((r) => <Badge key={r}>{ROLE_LABELS[r]}</Badge>)}
          </dd>
          <dt className="text-muted">创建时间</dt>
          <dd>{fmtDate(user.createdAt)}</dd>
        </dl>
      </section>
      {tenants && (
        <section aria-labelledby="user-tenants" className="space-y-4 rounded-[var(--radius)] border border-border bg-surface p-6">
          <h2 id="user-tenants" className="text-lg font-semibold">
            所属租户
          </h2>
          {tenants.length === 0 ? (
            <p className="text-sm text-muted">该用户暂未加入任何租户</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {tenants.map((t) => (
                <li key={t.id} className="flex items-center gap-3">
                  <Link href={`/tenants/${t.id}`} className="font-medium text-primary hover:underline">
                    {t.name}
                  </Link>
                  <span className="text-muted">{t.slug}</span>
                  <StatusBadge status={t.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
