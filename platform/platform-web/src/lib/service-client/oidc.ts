import "server-only";
import { z } from "zod";
import { getConfig } from "@/lib/config";

/**
 * 调用 platform-service 的 OIDC 接口（contracts/platform-service-api.yaml `/api/v1/oidc/*`）。
 * client secret、issuer、state/nonce/PKCE 都在 service 内，web 只透传 attempt 与令牌。
 * 这些接口匿名调用，不带 Authorization。
 */
export type OidcErrorKind = "bad_request" | "rejected" | "unavailable";

/** bad_request=400（attempt/state/回跳地址无效）；rejected=401（refresh token 被拒）；unavailable=网络错误、超时、5xx、响应不合约 */
export class OidcServiceError extends Error {
  constructor(readonly kind: OidcErrorKind) {
    super(`platform-service oidc: ${kind}`);
    this.name = "OidcServiceError";
  }
}

const TIMEOUT_MS = 5_000;

async function post<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getConfig().serviceUrl}/api/v1/oidc/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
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
const tokenSchema = z.object({
  sub: z.string().optional(),
  accessToken: z.string().min(1),
  refreshToken: z.string().optional(),
  idToken: z.string().optional(),
  expiresIn: z.number().int().positive(),
});
const logoutSchema = z.object({ url: z.string().min(1) });

export interface LoginStart {
  authorizationUrl: string;
  attempt: string;
}

/** 取得授权地址与加密的 attempt（交给浏览器 cookie 透传） */
export function startLogin(redirectUri: string): Promise<LoginStart> {
  return post("login", { redirectUri }, loginSchema);
}

export interface RefreshedTokens {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresInSeconds: number;
}

export interface TokenSet extends RefreshedTokens {
  sub: string;
}

/** 回调：把 attempt、code、state 交给 service 校验并换令牌 */
export async function exchangeCode(input: { attempt: string; code: string; state: string }): Promise<TokenSet> {
  const t = await post("token", input, tokenSchema);
  if (!t.sub) throw new OidcServiceError("unavailable"); // /token 必须带 sub
  return { sub: t.sub, accessToken: t.accessToken, refreshToken: t.refreshToken, idToken: t.idToken, expiresInSeconds: t.expiresIn };
}

/** 续期；refresh token 被拒时抛 kind="rejected" */
export async function refreshTokens(refreshToken: string): Promise<RefreshedTokens> {
  const t = await post("refresh", { refreshToken }, tokenSchema);
  return { accessToken: t.accessToken, refreshToken: t.refreshToken, idToken: t.idToken, expiresInSeconds: t.expiresIn };
}

/** IdP 的 end_session 地址；回跳地址须在 service 的白名单内 */
export async function buildLogoutUrl(postLogoutRedirectUri: string, idToken?: string): Promise<string> {
  const r = await post("logout-url", { postLogoutRedirectUri, ...(idToken ? { idToken } : {}) }, logoutSchema);
  return r.url;
}
