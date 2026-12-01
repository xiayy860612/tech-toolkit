import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logAudit, requestIdOf } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { LOGIN_ATTEMPT_COOKIE, loginAttemptCookieOptions, openAttempt } from "@/lib/oidc/login-attempt";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";
import { OidcServiceError, createSession } from "@/lib/service-client/oidc";

type FailureCode = "request_expired" | "cancelled" | "idp_unavailable" | "failed";

/** 登录回调：把 attempt、code、state 交给 platform-service 校验并建立会话；web 只拿到不透明会话 id，令牌留在 service */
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

  const attempt = openAttempt(request.cookies.get(LOGIN_ATTEMPT_COOKIE)?.value);
  const state = params.get("state");
  if (!attempt || !state) return fail("request_expired");

  const error = params.get("error");
  if (error) return fail(error === "access_denied" ? "cancelled" : "failed");

  const code = params.get("code");
  if (!code) return fail("failed");

  let created;
  try {
    created = await createSession({ attempt: attempt.attempt, code, state });
  } catch (err) {
    // state 不符、attempt 被篡改/过期、code 被拒都由 service 以 400 回报：让用户重新发起登录
    const kind = err instanceof OidcServiceError ? err.kind : "unavailable";
    return fail(kind === "bad_request" ? "request_expired" : kind === "rejected" ? "failed" : "idp_unavailable");
  }

  logAudit({ event: "login_success", sub: created.sub, requestId });
  const res = NextResponse.redirect(new URL(attempt.returnTo, config.baseUrl), 302);
  res.cookies.set(SESSION_COOKIE, created.sessionId, sessionCookieOptions(config)); // 每次登录 service 都生成新 id（防会话固定）
  res.cookies.set(LOGIN_ATTEMPT_COOKIE, "", { ...loginAttemptCookieOptions(config), maxAge: 0 });
  return res;
}
