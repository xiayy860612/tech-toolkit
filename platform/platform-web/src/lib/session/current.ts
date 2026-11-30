import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "./cookie";
import { getSessionStore, type PlatformSession } from "./store";

/** 按 cookie 值取会话；不存在返回 null */
export async function getSessionById(id: string | undefined | null): Promise<PlatformSession | null> {
  return id ? getSessionStore().get(id) : null;
}

/** 受保护页面使用：无会话 → 302 `/auth/login?returnTo=<原路径>`（原路径由 middleware 写入 x-pathname） */
export async function requireSession(): Promise<PlatformSession> {
  const session = await getSessionById((await cookies()).get(SESSION_COOKIE)?.value);
  if (session) return session;
  const returnTo = (await headers()).get("x-pathname") ?? "/";
  return redirect(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
}
