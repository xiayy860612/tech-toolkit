import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getConfig } from "@/lib/config";
import { LOGIN_ATTEMPT_COOKIE, loginAttemptCookieOptions, sealAttempt } from "@/lib/oidc/login-attempt";
import { sanitizeReturnTo } from "@/lib/security/return-to";
import { OidcServiceError, startLogin } from "@/lib/service-client/oidc";

/** 开始登录：向 platform-service 取授权地址与 attempt，写 LoginAttempt cookie，302 到 IdP */
export async function GET(request: NextRequest) {
  const config = getConfig();
  try {
    const { authorizationUrl, attempt } = await startLogin(`${config.baseUrl}/auth/callback`);
    const res = NextResponse.redirect(authorizationUrl, 302);
    // 同一浏览器只有一个 LoginAttempt cookie：后发起的登录覆盖先发起的
    res.cookies.set(
      LOGIN_ATTEMPT_COOKIE,
      sealAttempt({
        attempt,
        returnTo: sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo")),
        createdAt: new Date().toISOString(),
      }),
      loginAttemptCookieOptions(config),
    );
    return res;
  } catch (err) {
    const code = err instanceof OidcServiceError && err.kind !== "unavailable" ? "failed" : "idp_unavailable";
    return NextResponse.redirect(new URL(`/login?error=${code}`, config.baseUrl), 302);
  }
}
