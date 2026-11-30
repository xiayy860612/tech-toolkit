import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { sanitizeReturnTo } from "@/lib/security/return-to";
import { SESSION_COOKIE } from "./cookie";
import { resolveSession } from "./enforce";
import { getSessionStore, type PlatformSession } from "./store";

/** 按 cookie 值取会话；不存在返回 null */
export async function getSessionById(id: string | undefined | null): Promise<PlatformSession | null> {
  return id ? getSessionStore().get(id) : null;
}

/** 受保护页面使用：无会话或已失效（空闲/绝对期/续期被拒）→ 重定向到专门登录页 `/login?returnTo=<原路径>`（原路径由 middleware 写入 x-pathname） */
export async function requireSession(): Promise<PlatformSession> {
  const resolved = await resolveSession((await cookies()).get(SESSION_COOKIE)?.value, { requestId: crypto.randomUUID() });
  if (resolved.status === "ok" || resolved.status === "unavailable") return resolved.session;
  const returnTo = sanitizeReturnTo((await headers()).get("x-pathname"));
  return redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
}
