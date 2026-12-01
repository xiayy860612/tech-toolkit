import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sanitizeReturnTo } from "@/lib/security/return-to";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { resolveSession } from "@/lib/session/resolve";
import { LoginView } from "./login-view";

export const metadata = { title: "登录管理后台 · 平台管理" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** 专门登录页：已登录则直接回到 returnTo；未登录显示登录方式，由用户点击后才跳转身份提供方 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; returnTo?: string | string[] }>;
}) {
  const params = await searchParams;
  const returnTo = sanitizeReturnTo(first(params.returnTo));
  const sid = (await cookies()).get(SESSION_COOKIE)?.value;
  if (sid && (await resolveSession(sid, { requestId: crypto.randomUUID() })).status === "ok") redirect(returnTo);
  return <LoginView error={first(params.error)} returnTo={returnTo} />;
}
