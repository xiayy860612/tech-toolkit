import "server-only";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { AdminConfig } from "@/lib/config";

/**
 * 对 tenant-manager（Spring Authorization Server）的 OIDC 客户端：授权码 + PKCE S256、client_secret_basic。
 * 授权/退出地址走对外 issuer（浏览器跳转），令牌/JWKS/撤销走内网地址（BFF 直连）。
 * 令牌、授权码、client secret 都不写日志。
 */
export type OidcErrorKind = "rejected" | "unavailable";

export class OidcError extends Error {
  constructor(
    readonly kind: OidcErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "OidcError";
  }
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  /** access token 剩余有效秒数 */
  expiresIn: number;
}

const TIMEOUT_MS = 8_000;

export function buildAuthorizationUrl(cfg: AdminConfig, p: { state: string; nonce: string; challenge: string }): string {
  const u = new URL(`${cfg.issuer}/oauth2/authorize`);
  u.search = new URLSearchParams({
    response_type: "code",
    client_id: cfg.clientId,
    redirect_uri: `${cfg.baseUrl}/auth/callback`,
    scope: "openid",
    state: p.state,
    nonce: p.nonce,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
  }).toString();
  return u.toString();
}

/** RP-Initiated Logout：post_logout_redirect_uri 固定取自配置，不接受任何请求输入 */
export function buildLogoutUrl(cfg: AdminConfig, idToken: string): string {
  const u = new URL(`${cfg.issuer}/connect/logout`);
  u.search = new URLSearchParams({
    id_token_hint: idToken,
    client_id: cfg.clientId,
    post_logout_redirect_uri: `${cfg.baseUrl}/`,
  }).toString();
  return u.toString();
}

function basicAuth(cfg: AdminConfig): string {
  const enc = (v: string) => encodeURIComponent(v);
  return `Basic ${Buffer.from(`${enc(cfg.clientId)}:${enc(cfg.clientSecret)}`).toString("base64")}`;
}

async function post(cfg: AdminConfig, path: string, form: Record<string, string>): Promise<Response> {
  try {
    return await fetch(`${cfg.tenantManagerUrl}${path}`, {
      method: "POST",
      headers: { authorization: basicAuth(cfg), "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams(form).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new OidcError("unavailable", "令牌端点不可达");
  }
}

async function tokenRequest(cfg: AdminConfig, form: Record<string, string>): Promise<TokenSet> {
  const res = await post(cfg, "/oauth2/token", form);
  if (res.status >= 500) throw new OidcError("unavailable", `令牌端点错误 ${res.status}`);
  if (!res.ok) throw new OidcError("rejected", `令牌端点拒绝 ${res.status}`);
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.access_token !== "string") throw new OidcError("rejected", "令牌响应无效");
  return {
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : undefined,
    idToken: typeof body.id_token === "string" ? body.id_token : undefined,
    expiresIn: typeof body.expires_in === "number" ? body.expires_in : 0,
  };
}

export function exchangeCode(cfg: AdminConfig, p: { code: string; verifier: string }): Promise<TokenSet> {
  return tokenRequest(cfg, {
    grant_type: "authorization_code",
    code: p.code,
    redirect_uri: `${cfg.baseUrl}/auth/callback`,
    code_verifier: p.verifier,
  });
}

/** refresh token 每次使用即轮换：调用方必须保存返回的新 refresh token */
export function refreshTokens(cfg: AdminConfig, refreshToken: string): Promise<TokenSet> {
  return tokenRequest(cfg, { grant_type: "refresh_token", refresh_token: refreshToken });
}

/** 退出时撤销 refresh token：尽力而为，任何失败都忽略（授权最终由过期/服务端撤销兜底） */
export async function revokeToken(cfg: AdminConfig, refreshToken: string): Promise<void> {
  try {
    await post(cfg, "/oauth2/revoke", { token: refreshToken, token_type_hint: "refresh_token" });
  } catch {
    /* best-effort */
  }
}

const jwksCache = new Map<string, JWTVerifyGetKey>();
function jwks(cfg: AdminConfig): JWTVerifyGetKey {
  let set = jwksCache.get(cfg.tenantManagerUrl);
  if (!set) {
    set = createRemoteJWKSet(new URL(`${cfg.tenantManagerUrl}/oauth2/jwks`));
    jwksCache.set(cfg.tenantManagerUrl, set);
  }
  return set;
}

/** 校验 id_token：签名（JWKS）、iss、aud=client_id、exp、nonce */
export async function verifyIdToken(cfg: AdminConfig, idToken: string, nonce: string): Promise<{ sub: string }> {
  try {
    const { payload } = await jwtVerify(idToken, jwks(cfg), { issuer: cfg.issuer, audience: cfg.clientId, algorithms: ["RS256"] });
    if (payload.nonce !== nonce || typeof payload.sub !== "string") throw new Error("nonce/sub");
    return { sub: payload.sub };
  } catch {
    throw new OidcError("rejected", "id_token 校验失败");
  }
}
