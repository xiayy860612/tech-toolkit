import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logAudit, requestIdOf } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { buildLogoutUrl, revokeToken } from "@/lib/oidc/client";
import { problem } from "@/lib/problem";
import { isSameOrigin } from "@/lib/security/same-origin";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";
import { destroySession } from "@/lib/session/manager";

/**
 * 退出：同源 + 自定义头校验；销毁服务端会话、尽力撤销 refresh token，
 * 返回 tenant-manager 的 RP-Initiated Logout 地址（id_token_hint + 固定 post_logout_redirect_uri），由浏览器整页跳转。
 * 没有会话时幂等返回 /login。
 */
export async function POST(request: NextRequest) {
  const config = getConfig();
  if (!isSameOrigin(request, config.baseUrl) || request.headers.get("x-requested-with") !== "platform-admin") {
    return problem(403, "csrf_failed");
  }

  const session = destroySession(request.cookies.get(SESSION_COOKIE)?.value);
  let redirectUrl = "/login";
  if (session) {
    if (session.refreshToken) await revokeToken(config, session.refreshToken);
    if (session.idToken) redirectUrl = buildLogoutUrl(config, session.idToken);
    logAudit({ event: "logout", sub: session.sub, requestId: requestIdOf(request) });
  }

  const res = NextResponse.json({ redirectUrl }, { headers: { "cache-control": "no-store" } });
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(config), maxAge: 0 });
  return res;
}
