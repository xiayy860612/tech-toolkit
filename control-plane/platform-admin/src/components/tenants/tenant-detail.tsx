import { StatusBadge } from "@/components/common/status-badge";
import type { components } from "@/lib/service-client/types.generated";
import { fmtDate } from "@/components/users/users-table";
import { TenantActions } from "./tenant-actions";

type Tenant = components["schemas"]["Tenant"];

export function TenantDetail({ tenant }: { tenant: Tenant }) {
  return (
    <section aria-labelledby="tenant-info" className="space-y-4 rounded-[var(--radius)] border border-border bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="tenant-info" className="text-lg font-semibold">
          基本信息
        </h2>
        <TenantActions tenant={tenant} />
      </div>
      <dl className="grid grid-cols-[8rem_1fr] gap-y-3 text-sm">
        <dt className="text-muted">名称</dt>
        <dd>{tenant.name}</dd>
        <dt className="text-muted">Slug</dt>
        <dd>{tenant.slug}</dd>
        <dt className="text-muted">状态</dt>
        <dd>
          <StatusBadge status={tenant.status} />
        </dd>
        <dt className="text-muted">创建时间</dt>
        <dd>{fmtDate(tenant.createdAt)}</dd>
      </dl>
    </section>
  );
}
