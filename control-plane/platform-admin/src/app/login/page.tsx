import { redirect } from "next/navigation";
import { sanitizeReturnTo } from "@/lib/security/return-to";
import { getCurrent } from "@/lib/session/current";
import { LoginView } from "./login-view";

export const metadata = { title: "登录管理后台 · 控制面管理" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** 专门登录页：已登录则直接回到 returnTo；未登录显示登录按钮，由用户点击后才跳转 tenant-manager 登录页 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; returnTo?: string | string[] }>;
}) {
  const params = await searchParams;
  const returnTo = sanitizeReturnTo(first(params.returnTo));
  if ((await getCurrent()).status === "ok") redirect(returnTo);
  return <LoginView error={first(params.error)} returnTo={returnTo} />;
}
