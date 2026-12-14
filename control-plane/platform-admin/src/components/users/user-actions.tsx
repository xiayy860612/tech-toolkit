"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/shell/current-user";
import type { components } from "@/lib/service-client/types.generated";
import { EditUserDialog, ResetPasswordDialog, RolesDialog, UserStatusDialog } from "./user-dialogs";

type User = components["schemas"]["User"];
type Action = "edit" | "password" | "roles" | "status";

/** 用户行操作：按当前用户权限显示（界面提示；服务端始终校验）。无任何可用操作时不渲染 */
export function UserActions({ user }: { user: User }) {
  const canWrite = useCan("USER_WRITE");
  const canAssign = useCan("ROLE_ASSIGN");
  const [action, setAction] = useState<Action | null>(null);
  if (!canWrite && !canAssign) return null;
  const close = (open: boolean) => !open && setAction(null);
  const btn = (a: Action, label: string) => (
    <Button variant="outline" size="sm" aria-label={`${label} ${user.username}`} onClick={() => setAction(a)}>
      {label}
    </Button>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {canWrite && btn("edit", "编辑")}
      {canAssign && btn("roles", "角色")}
      {canWrite && btn("password", "重置密码")}
      {canWrite && btn("status", user.status === "ACTIVE" ? "停用" : "启用")}
      {action === "edit" && <EditUserDialog user={user} open onOpenChange={close} />}
      {action === "roles" && <RolesDialog user={user} open onOpenChange={close} />}
      {action === "password" && <ResetPasswordDialog user={user} open onOpenChange={close} />}
      {action === "status" && <UserStatusDialog user={user} open onOpenChange={close} />}
    </div>
  );
}
