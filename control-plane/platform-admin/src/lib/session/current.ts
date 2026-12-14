import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { logAudit } from "@/lib/audit";
import { problemMessage } from "@/lib/problem-message";
import { sanitizeReturnTo } from "@/lib/security/return-to";
import type { ApiResult } from "@/lib/service-client";
import { getMe, type Me } from "@/lib/service-client/api";
import { SESSION_COOKIE } from "./cookie";

export type Current =
  | { status: "ok"; sid: string; me: Me }
  | { status: "unavailable" }
  | { status: "none" }
  | { status: "expired" };

/** 解析当前请求的会话与用户（同一次渲染内只调用一次 /me） */
export const getCurrent = cache(async (): Promise<Current> => {
  const sid = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!sid) return { status: "none" };
  const r = await getMe(sid);
  if (r.ok) return { status: "ok", sid, me: r.data };
  if (r.status === 401) {
    logAudit({ event: "session_expired", reason: "page", requestId: crypto.randomUUID() });
    return { status: "expired" };
  }
  return { status: "unavailable" };
});

export async function redirectToLogin(): Promise<never> {
  const returnTo = sanitizeReturnTo((await headers()).get("x-pathname"));
  return redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
}

/** 受保护页面使用：无会话/已失效 → 重定向 /login?returnTo=<原路径>（由 middleware 写入 x-pathname）；服务暂不可用时放行并由调用方提示 */
export async function requireSession(): Promise<Extract<Current, { status: "ok" | "unavailable" }>> {
  const c = await getCurrent();
  if (c.status === "ok" || c.status === "unavailable") return c;
  return redirectToLogin();
}

export type Read<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

/**
 * 解包页面读取结果：401 → 登录页；404 → not-found；其余失败返回中文提示（由页面内联展示，
 * 不抛异常——生产环境 Next 会隐藏服务端组件错误的 message）。
 */
export async function readResult<T>(result: ApiResult<T>): Promise<Read<T>> {
  if (result.ok) return { data: result.data };
  if (result.status === 401) return redirectToLogin();
  if (result.status === 404) notFound();
  return { error: problemMessage(result.status, result.problem) };
}
