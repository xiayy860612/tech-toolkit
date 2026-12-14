import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logAudit, requestIdOf } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { LOGIN_ATTEMPT_COOKIE, getAttemptStore, loginAttemptCookieOptions } from "@/lib/oidc/attempts";
import { OidcError, exchangeCode, verifyIdToken } from "@/lib/oidc/client";
import { safeEqual } from "@/lib/oidc/pkce";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";
import { createSession } from "@/lib/session/manager";

type FailureCode = "request_expired" | "cancelled" | "idp_unavailable" | "failed";

/** 登录回调：校验 state（取出即删除，防重放）→ 授权码换令牌 → 校验 id_token → 建服务端会话 → 重定向 returnTo */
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

  const attempt = getAttemptStore().take(request.cookies.get(LOGIN_ATTEMPT_COOKIE)?.value);
  const state = params.get("state");
  if (!attempt || !state || !safeEqual(state, attempt.state)) return fail("request_expired");

  const error = params.get("error");
  if (error) return fail(error === "access_denied" ? "cancelled" : "failed");
  const code = params.get("code");
  if (!code) return fail("failed");

  let sessionId: string;
  let sub: string;
  try {
    const tokens = await exchangeCode(config, { code, verifier: attempt.verifier });
    if (!tokens.idToken) return fail("failed");
    ({ sub } = await verifyIdToken(config, tokens.idToken, attempt.nonce));
    sessionId = createSession(tokens, sub);
  } catch (err) {
    return fail(err instanceof OidcError && err.kind === "rejected" ? "failed" : "idp_unavailable");
  }

  logAudit({ event: "login_success", sub, requestId });
  const res = NextResponse.redirect(new URL(attempt.returnTo, config.baseUrl), 302);
  res.cookies.set(SESSION_COOKIE, sessionId, sessionCookieOptions(config)); // 每次登录都是新 id（防会话固定）
  res.cookies.set(LOGIN_ATTEMPT_COOKIE, "", { ...loginAttemptCookieOptions(config), maxAge: 0 });
  return res;
}
