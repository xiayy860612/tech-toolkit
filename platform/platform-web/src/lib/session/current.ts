import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { sanitizeReturnTo } from "@/lib/security/return-to";
import { SESSION_COOKIE } from "./cookie";
import { resolveSession, type Resolved } from "./resolve";

/** 受保护页面使用：无会话或 service 判已失效 → 重定向到专门登录页 `/login?returnTo=<原路径>`（原路径由 middleware 写入 x-pathname）；service 暂不可用时放行 */
export async function requireSession(): Promise<Extract<Resolved, { status: "ok" | "unavailable" }>> {
  const resolved = await resolveSession((await cookies()).get(SESSION_COOKIE)?.value, { requestId: crypto.randomUUID() });
  if (resolved.status === "ok" || resolved.status === "unavailable") return resolved;
  const returnTo = sanitizeReturnTo((await headers()).get("x-pathname"));
  return redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
}
