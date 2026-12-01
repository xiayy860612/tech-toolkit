import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logAudit, requestIdOf } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { endSession } from "@/lib/oidc/logout";
import { problem } from "@/lib/problem";
import { isSameOrigin } from "@/lib/security/same-origin";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";

/**
 * 退出：同源 + 自定义头校验；让 service 销毁会话并返回 Keycloak 退出地址（未登录幂等返回 /login）。
 * service 不可用时仍清除浏览器 cookie 并回 /login（会话留在 service 里直到其空闲/绝对期结束）。
 */
export async function POST(request: NextRequest) {
  const config = getConfig();
  if (!isSameOrigin(request, config.baseUrl) || request.headers.get("x-requested-with") !== "platform-web") {
    return problem(403, "csrf_failed");
  }

  const sid = request.cookies.get(SESSION_COOKIE)?.value;
  let redirectUrl = "/login";
  if (sid) {
    const requestId = requestIdOf(request);
    try {
      redirectUrl = await endSession(sid);
      logAudit({ event: "logout", requestId });
    } catch {
      logAudit({ event: "logout", reason: "service_unavailable", requestId });
    }
  }

  const res = NextResponse.json({ redirectUrl }, { headers: { "cache-control": "no-store" } });
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(config), maxAge: 0 });
  return res;
}
