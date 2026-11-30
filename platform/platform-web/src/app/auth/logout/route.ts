import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logAudit, requestIdOf } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { buildLogoutUrl } from "@/lib/oidc/logout";
import { problem } from "@/lib/problem";
import { isSameOrigin } from "@/lib/security/same-origin";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";
import { getSessionById } from "@/lib/session/current";
import { getSessionStore } from "@/lib/session/store";

/** 退出：同源 + 自定义头校验；结束 Platform 会话，返回 Keycloak 退出地址（未登录幂等返回 /login） */
export async function POST(request: NextRequest) {
  const config = getConfig();
  if (!isSameOrigin(request, config.baseUrl) || request.headers.get("x-requested-with") !== "platform-web") {
    return problem(403, "csrf_failed");
  }

  const session = await getSessionById(request.cookies.get(SESSION_COOKIE)?.value);
  let redirectUrl = "/login";
  if (session) {
    try {
      redirectUrl = await buildLogoutUrl(session.idToken); // 先构造，失败则保留会话
    } catch {
      return problem(503, "service_unavailable");
    }
    await getSessionStore().destroy(session.id);
    logAudit({ event: "logout", sub: session.sub, requestId: requestIdOf(request) });
  }

  const res = NextResponse.json({ redirectUrl }, { headers: { "cache-control": "no-store" } });
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(config), maxAge: 0 });
  return res;
}
