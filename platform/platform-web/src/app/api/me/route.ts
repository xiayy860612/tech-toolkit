import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { requestIdOf } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { problem } from "@/lib/problem";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";
import { resolveSession } from "@/lib/session/resolve";

/** 当前登录用户：BFF 代理 platform-service `GET /api/v1/me`（以会话 id 鉴权），令牌从不到 web */
export async function GET(request: NextRequest) {
  const resolved = await resolveSession(request.cookies.get(SESSION_COOKIE)?.value, { requestId: requestIdOf(request) });
  switch (resolved.status) {
    case "none":
      return problem(401, "unauthenticated");
    case "expired": {
      const res = problem(401, "session_expired");
      res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(getConfig()), maxAge: 0 });
      return res;
    }
    case "unavailable":
      return problem(503, "service_unavailable");
    default:
      return NextResponse.json(resolved.me, { headers: { "cache-control": "no-store" } });
  }
}
