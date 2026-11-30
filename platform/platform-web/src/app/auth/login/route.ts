import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import * as oidc from "openid-client";
import { getConfig } from "@/lib/config";
import { buildLoginUrl, classifyOidcError } from "@/lib/oidc/client";
import {
  LOGIN_ATTEMPT_COOKIE,
  loginAttemptCookieOptions,
  sealAttempt,
  type LoginAttempt,
} from "@/lib/oidc/login-attempt";
import { sanitizeReturnTo } from "@/lib/security/return-to";

/** 开始登录：生成 state/nonce/PKCE，写 LoginAttempt cookie，302 到 Keycloak */
export async function GET(request: NextRequest) {
  const config = getConfig();
  const codeVerifier = oidc.randomPKCECodeVerifier();
  const attempt: LoginAttempt = {
    state: oidc.randomState(),
    nonce: oidc.randomNonce(),
    codeVerifier,
    returnTo: sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo")),
    createdAt: new Date().toISOString(),
  };
  try {
    const url = await buildLoginUrl({
      state: attempt.state,
      nonce: attempt.nonce,
      codeChallenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
    });
    const res = NextResponse.redirect(url, 302);
    // 同一浏览器只有一个 LoginAttempt cookie：后发起的登录覆盖先发起的
    res.cookies.set(LOGIN_ATTEMPT_COOKIE, sealAttempt(attempt, config.oidc.clientSecret), loginAttemptCookieOptions(config));
    return res;
  } catch (err) {
    return NextResponse.redirect(new URL(`/login?error=${classifyOidcError(err)}`, config.baseUrl), 302);
  }
}
