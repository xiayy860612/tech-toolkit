import "server-only";
import { getConfig } from "@/lib/config";
import type { Problem } from "@/lib/problem-message";
import { destroySession, getSession } from "@/lib/session/manager";

/** 转发结果：session 表示登录态不可用（BFF 回 401），unavailable 表示上游不可达（BFF 回 503） */
export type Forwarded =
  | { kind: "response"; status: number; contentType: string | null; body: string }
  | { kind: "session"; reason: "none" | "expired" }
  | { kind: "unavailable" };

export interface ForwardInit {
  method: string;
  /** 相对 /api/v1 的路径，如 /users/123 */
  path: string;
  /** 含前导 `?` 的查询串 */
  search?: string;
  body?: string;
}

const TIMEOUT_MS = 10_000;

async function send(accessToken: string, init: ForwardInit): Promise<Response | null> {
  try {
    return await fetch(`${getConfig().tenantManagerUrl}/api/v1${init.path}${init.search ?? ""}`, {
      method: init.method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
        ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: init.body,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return null;
  }
}

async function toForwarded(res: Response): Promise<Forwarded> {
  return { kind: "response", status: res.status, contentType: res.headers.get("content-type"), body: res.status === 204 ? "" : await res.text() };
}

/**
 * 带会话调用 tenant-manager：自动续期（access token 临近过期）；上游 401（令牌被撤销/用户被停用）
 * 时强制续期并重试一次，仍 401 则销毁会话。令牌只在这里使用，绝不返回给调用方。
 */
export async function forward(sessionId: string | undefined, init: ForwardInit): Promise<Forwarded> {
  const first = await getSession(sessionId);
  if (first.status === "none" || first.status === "expired") return { kind: "session", reason: first.status };
  if (first.status === "unavailable") return { kind: "unavailable" };

  const firstToken = first.session.accessToken; // 会话对象会被续期就地更新，先留存
  let res = await send(firstToken, init);
  if (res === null) return { kind: "unavailable" };
  if (res.status === 401) {
    const second = await getSession(sessionId, { forceRefresh: true });
    if (second.status === "unavailable") return { kind: "unavailable" };
    if (second.status !== "ok") return { kind: "session", reason: "expired" };
    // 令牌没换成（令牌端点暂不可用）：不能据此判定会话失效，也无需重放同一令牌
    if (second.session.accessToken === firstToken) return { kind: "unavailable" };
    res = await send(second.session.accessToken, init);
    if (res === null) return { kind: "unavailable" };
    if (res.status === 401) {
      destroySession(sessionId);
      return { kind: "session", reason: "expired" };
    }
  }
  return toForwarded(res);
}

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; problem: Problem };

type QueryValue = string | number | undefined;

/** 服务端（页面）使用的 JSON 调用：把转发结果规整为 ApiResult */
export async function callApi<T>(
  sessionId: string | undefined,
  method: string,
  path: string,
  opts: { query?: Record<string, QueryValue>; body?: unknown } = {},
): Promise<ApiResult<T>> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== "") qs.set(k, String(v));
  const search = qs.size > 0 ? `?${qs.toString()}` : "";
  const r = await forward(sessionId, { method, path, search, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  if (r.kind === "session") {
    return { ok: false, status: 401, problem: { status: 401, code: r.reason === "none" ? "unauthenticated" : "session_expired" } };
  }
  if (r.kind === "unavailable") return { ok: false, status: 503, problem: { status: 503, code: "service_unavailable" } };
  if (r.status >= 200 && r.status < 300) {
    return { ok: true, status: r.status, data: (r.body ? JSON.parse(r.body) : undefined) as T };
  }
  let problem: Problem = { status: r.status };
  try {
    problem = { ...(JSON.parse(r.body) as Problem), status: r.status };
  } catch {
    /* 非 JSON 错误体：只保留状态 */
  }
  return { ok: false, status: r.status, problem };
}
