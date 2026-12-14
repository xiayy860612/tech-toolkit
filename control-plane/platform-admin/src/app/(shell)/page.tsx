import { redirect } from "next/navigation";
import { Forbidden } from "@/components/common/forbidden";
import { can } from "@/lib/permissions";
import { requireSession } from "@/lib/session/current";

/** 首页：按权限落到第一个可用的功能；都没有则提示无权限（避免重定向循环） */
export default async function HomePage() {
  const current = await requireSession();
  if (current.status !== "ok") return null;
  if (can(current.me, "USER_READ")) redirect("/users");
  if (can(current.me, "TENANT_READ")) redirect("/tenants");
  return <Forbidden what="任何管理功能" />;
}
