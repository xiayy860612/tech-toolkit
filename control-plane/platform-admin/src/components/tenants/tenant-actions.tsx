"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/shell/current-user";
import type { components } from "@/lib/service-client/types.generated";
import { EditTenantDialog, TenantStatusDialog } from "./tenant-dialogs";

type Tenant = components["schemas"]["Tenant"];

/** 租户操作：需要 TENANT_WRITE（界面提示；服务端始终校验）。无权限不渲染 */
export function TenantActions({ tenant }: { tenant: Tenant }) {
  const canWrite = useCan("TENANT_WRITE");
  const [action, setAction] = useState<"edit" | "status" | null>(null);
  if (!canWrite) return null;
  const close = (open: boolean) => !open && setAction(null);
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" aria-label={`编辑 ${tenant.slug}`} onClick={() => setAction("edit")}>
        编辑
      </Button>
      <Button variant="outline" size="sm" aria-label={`${tenant.status === "ACTIVE" ? "停用" : "启用"} ${tenant.slug}`} onClick={() => setAction("status")}>
        {tenant.status === "ACTIVE" ? "停用" : "启用"}
      </Button>
      {action === "edit" && <EditTenantDialog tenant={tenant} open onOpenChange={close} />}
      {action === "status" && <TenantStatusDialog tenant={tenant} open onOpenChange={close} />}
    </div>
  );
}
