import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { requestIdOf } from "@/lib/audit";
import { problem } from "@/lib/problem";
import { getMe } from "@/lib/service-client";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { resolveSession } from "@/lib/session/enforce";
import { expireSession } from "@/lib/session/expire";

/** 当前登录用户：BFF 代理 platform-service `GET /api/v1/me`，令牌不出服务端 */
export async function GET(request: NextRequest) {
  const requestId = requestIdOf(request);
  const resolved = await resolveSession(request.cookies.get(SESSION_COOKIE)?.value, { requestId });
  switch (resolved.status) {
    case "none":
      return problem(401, "unauthenticated");
    case "expired":
      return problem(401, "session_expired");
    case "unavailable":
      return problem(503, "service_unavailable");
  }

  const result = await getMe(resolved.session.accessToken);
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.me, { headers: { "cache-control": "no-store" } });
    case "unauthenticated":
      await expireSession(resolved.session, "service_rejected", requestId);
      return problem(401, "session_expired");
    default:
      return problem(503, "service_unavailable");
  }
}
