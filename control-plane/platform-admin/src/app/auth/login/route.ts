import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getConfig } from "@/lib/config";
import { LOGIN_ATTEMPT_COOKIE, getAttemptStore, loginAttemptCookieOptions } from "@/lib/oidc/attempts";
import { buildAuthorizationUrl } from "@/lib/oidc/client";
import { challengeS256, randomToken } from "@/lib/oidc/pkce";
import { sanitizeReturnTo } from "@/lib/security/return-to";

/**
 * 开始登录：生成 state / nonce / PKCE verifier 存服务端，302 到 tenant-manager 的授权端点。
 * 浏览器只拿到不透明的 attempt id（HttpOnly cookie）；同一浏览器后发起的登录覆盖先发起的。
 */
export async function GET(request: NextRequest) {
  const config = getConfig();
  const verifier = randomToken();
  const state = randomToken();
  const nonce = randomToken();
  const attemptId = getAttemptStore().put({ state, nonce, verifier, returnTo: sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo")) });
  const res = NextResponse.redirect(buildAuthorizationUrl(config, { state, nonce, challenge: challengeS256(verifier) }), 302);
  res.cookies.set(LOGIN_ATTEMPT_COOKIE, attemptId, loginAttemptCookieOptions(config));
  return res;
}
