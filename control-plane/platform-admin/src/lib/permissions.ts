import type { components } from "@/lib/service-client/types.generated";

export type Permission = components["schemas"]["Permission"];
export type PlatformRole = components["schemas"]["PlatformRole"];
export type Me = components["schemas"]["Me"];

export const PLATFORM_ROLES: readonly PlatformRole[] = ["PLATFORM_ADMIN", "PLATFORM_OPERATOR", "PLATFORM_AUDITOR"];

export const ROLE_LABELS: Record<PlatformRole, string> = {
  PLATFORM_ADMIN: "平台管理员",
  PLATFORM_OPERATOR: "平台运营",
  PLATFORM_AUDITOR: "平台审计",
};

/** 界面提示用：服务端始终以数据库为准做真正的鉴权（FR-040），这里只决定显示/禁用哪些入口 */
export function can(me: Pick<Me, "permissions"> | null | undefined, permission: Permission): boolean {
  return me?.permissions.includes(permission) ?? false;
}
