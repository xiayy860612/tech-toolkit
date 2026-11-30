import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logAudit, requestIdOf } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { classifyOidcError, exchangeCode } from "@/lib/oidc/client";
import { LOGIN_ATTEMPT_COOKIE, loginAttemptCookieOptions, openAttempt } from "@/lib/oidc/login-attempt";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";

type FailureCode = "request_expired" | "cancelled" | "idp_unavailable" | "failed";

/** Keycloak 登录回调：校验 state/nonce/PKCE，换令牌，新建会话 */
export async function GET(request: NextRequest) {
  const config = getConfig();
  const requestId = requestIdOf(request);
  const params = request.nextUrl.searchParams;

  const fail = (code: FailureCode) => {
    logAudit({ event: "login_failure", reason: code, requestId });
    const res = NextResponse.redirect(new URL(`/login?error=${code}`, config.baseUrl), 302);
    res.cookies.set(LOGIN_ATTEMPT_COOKIE, "", { ...loginAttemptCookieOptions(config), maxAge: 0 });
    return res;
  };

  const attempt = openAttempt(request.cookies.get(LOGIN_ATTEMPT_COOKIE)?.value, config.oidc.clientSecret);
  if (!attempt || !params.get("state") || params.get("state") !== attempt.state) return fail("request_expired");

  const error = params.get("error");
  if (error) return fail(error === "access_denied" ? "cancelled" : "failed");

  let tokens;
  try {
    tokens = await exchangeCode(request.nextUrl.search, attempt);
  } catch (err) {
    return fail(classifyOidcError(err));
  }

  const store = getSessionStore();
  const oldId = request.cookies.get(SESSION_COOKIE)?.value;
  if (oldId) await store.destroy(oldId); // 旧会话作废；新会话一定是新 id（防会话固定）
  const now = new Date();
  const session = await store.create({
    sub: tokens.sub,
    createdAt: now.toISOString(),
    lastAccessedAt: now.toISOString(),
    accessToken: tokens.accessToken,
    accessTokenExpiresAt: new Date(now.getTime() + tokens.expiresInSeconds * 1000).toISOString(),
    refreshToken: tokens.refreshToken,
    idToken: tokens.idToken,
  });

  logAudit({ event: "login_success", sub: tokens.sub, requestId });
  const res = NextResponse.redirect(new URL(attempt.returnTo, config.baseUrl), 302);
  res.cookies.set(SESSION_COOKIE, session.id, sessionCookieOptions(config));
  res.cookies.set(LOGIN_ATTEMPT_COOKIE, "", { ...loginAttemptCookieOptions(config), maxAge: 0 });
  return res;
}
