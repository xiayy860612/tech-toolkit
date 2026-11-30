import "server-only";
import * as oidc from "openid-client";
import { getConfig } from "@/lib/config";

let cached: { key: string; promise: Promise<oidc.Configuration> } | undefined;

/** issuer 发现（成功后缓存；失败不缓存，下次重试） */
export function getOidcConfig(): Promise<oidc.Configuration> {
  const { oidc: c } = getConfig();
  const key = `${c.issuerUri}|${c.clientId}`;
  if (cached?.key === key) return cached.promise;
  const insecure = c.issuerUri.startsWith("http://"); // 仅本地开发的 http Keycloak
  const promise = oidc.discovery(new URL(c.issuerUri), c.clientId, c.clientSecret, undefined, {
    execute: insecure ? [oidc.allowInsecureRequests] : [],
  });
  cached = { key, promise };
  promise.catch(() => {
    if (cached?.promise === promise) cached = undefined;
  });
  return promise;
}

export function resetOidcConfigCache(): void {
  cached = undefined;
}

export const redirectUri = () => `${getConfig().baseUrl}/auth/callback`;

export interface AuthorizationParams {
  state: string;
  nonce: string;
  codeChallenge: string;
}

export async function buildLoginUrl(p: AuthorizationParams): Promise<URL> {
  const config = await getOidcConfig();
  return oidc.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri(),
    scope: "openid profile email",
    state: p.state,
    nonce: p.nonce,
    code_challenge: p.codeChallenge,
    code_challenge_method: "S256",
  });
}

export interface TokenSet {
  sub: string;
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresInSeconds: number;
}

/** 用回跳 URL（含 code、state）换令牌；校验 state、nonce、PKCE、id_token 签名 */
export async function exchangeCode(
  callbackSearch: string,
  checks: { state: string; nonce: string; codeVerifier: string },
): Promise<TokenSet> {
  const config = await getOidcConfig();
  const currentUrl = new URL(`${redirectUri()}${callbackSearch}`);
  const tokens = await oidc.authorizationCodeGrant(config, currentUrl, {
    expectedState: checks.state,
    expectedNonce: checks.nonce,
    pkceCodeVerifier: checks.codeVerifier,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  if (!claims?.sub) throw new Error("id_token 缺少 sub");
  return {
    sub: claims.sub,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    idToken: tokens.id_token,
    expiresInSeconds: tokens.expires_in ?? 60,
  };
}

export interface RefreshedTokens {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresInSeconds: number;
}

/** 用 refresh token 续期；被拒时抛 ResponseBodyError(invalid_grant) */
export async function refreshTokens(refreshToken: string): Promise<RefreshedTokens> {
  const config = await getOidcConfig();
  const t = await oidc.refreshTokenGrant(config, refreshToken);
  return {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    idToken: t.id_token,
    expiresInSeconds: t.expires_in ?? 60,
  };
}

/** 把 openid-client 抛出的错误归类：Keycloak 不可达 / 5xx / 超时 → idp_unavailable，其余 → failed */
export function classifyOidcError(err: unknown): "idp_unavailable" | "failed" {
  if (err instanceof TypeError) return "idp_unavailable"; // fetch 网络错误
  if (err instanceof oidc.ResponseBodyError && err.status >= 500) return "idp_unavailable";
  if (err instanceof oidc.ClientError) {
    if (err.code === "OAUTH_TIMEOUT" || err.code === "OAUTH_ABORT") return "idp_unavailable";
    if (err.code === "OAUTH_RESPONSE_IS_NOT_CONFORM") return "idp_unavailable"; // 非预期 HTTP 状态（如 5xx）
  }
  return "failed";
}
