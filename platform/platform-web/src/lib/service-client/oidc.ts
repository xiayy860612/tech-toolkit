import "server-only";
import { z } from "zod";
import { getConfig } from "@/lib/config";

/**
 * 调用 platform-service 的 OIDC 接口（contracts/platform-service-api.yaml `/api/v1/oidc/*`）。
 * client secret、issuer、state/nonce/PKCE、令牌与会话都在 service 内；web 只透传 attempt，
 * 并持有 service 返回的不透明会话 id（R11）。login / session 匿名调用，logout 带会话 id。
 */
export type OidcErrorKind = "bad_request" | "rejected" | "unavailable";

/** bad_request=400（attempt/state/回跳地址无效）；rejected=401；unavailable=网络错误、超时、5xx、响应不合约 */
export class OidcServiceError extends Error {
  constructor(readonly kind: OidcErrorKind) {
    super(`platform-service oidc: ${kind}`);
    this.name = "OidcServiceError";
  }
}

const TIMEOUT_MS = 5_000;

async function post<T>(path: string, body: unknown, schema: z.ZodType<T>, sessionId?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getConfig().serviceUrl}/api/v1/oidc/${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(sessionId ? { authorization: `Session ${sessionId}` } : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new OidcServiceError("unavailable");
  }
  if (res.status === 400) throw new OidcServiceError("bad_request");
  if (res.status === 401) throw new OidcServiceError("rejected");
  if (res.status !== 200) throw new OidcServiceError("unavailable");
  try {
    const parsed = schema.safeParse(await res.json());
    if (parsed.success) return parsed.data;
  } catch {
    // 不是 JSON
  }
  throw new OidcServiceError("unavailable");
}

const loginSchema = z.object({ authorizationUrl: z.string().min(1), attempt: z.string().min(1) });
const sessionSchema = z.object({ sessionId: z.string().min(1), sub: z.string().min(1) });
const logoutSchema = z.object({ url: z.string().min(1) });

export interface LoginStart {
  authorizationUrl: string;
  attempt: string;
}

/** 取得授权地址与加密的 attempt（交给浏览器 cookie 透传） */
export function startLogin(redirectUri: string): Promise<LoginStart> {
  return post("login", { redirectUri }, loginSchema);
}

export interface CreatedSession {
  sessionId: string;
  sub: string;
}

/** 回调：把 attempt、code、state 交给 service 校验并建立会话；只返回不透明会话 id 与 sub，没有任何令牌 */
export async function createSession(input: { attempt: string; code: string; state: string }): Promise<CreatedSession> {
  const r = await post("session", input, sessionSchema);
  return { sessionId: r.sessionId, sub: r.sub };
}

/** 让 service 销毁会话并给出 IdP 的 end_session 地址；回跳地址须在 service 的白名单内 */
export async function logoutSession(sessionId: string, postLogoutRedirectUri: string): Promise<string> {
  const r = await post("logout", { postLogoutRedirectUri }, logoutSchema, sessionId);
  return r.url;
}
