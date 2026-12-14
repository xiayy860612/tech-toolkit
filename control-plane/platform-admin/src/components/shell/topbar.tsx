"use client";
import { ROLE_LABELS } from "@/lib/permissions";
import { useCurrentUser } from "./current-user";
import { UserMenu } from "./user-menu";

/** 顶栏：当前用户的平台角色与头像菜单 */
export function Topbar() {
  const me = useCurrentUser();
  return (
    <header className="flex h-16 shrink-0 items-center gap-4 border-b border-border bg-surface px-6">
      <p className="min-w-0 truncate text-sm text-muted">
        {me.platformRoles.length > 0 ? me.platformRoles.map((r) => ROLE_LABELS[r]).join("、") : "无平台角色"}
      </p>
      <div className="ml-auto">
        <UserMenu />
      </div>
    </header>
  );
}
