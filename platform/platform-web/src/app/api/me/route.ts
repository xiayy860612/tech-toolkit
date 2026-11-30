import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { problem } from "@/lib/problem";
import { getMe } from "@/lib/service-client";
import { getSessionById } from "@/lib/session/current";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";

/** 当前登录用户：BFF 代理 platform-service `GET /api/v1/me`，令牌不出服务端 */
export async function GET(request: NextRequest) {
  const session = await getSessionById(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return problem(401, "unauthenticated");

  const result = await getMe(session.accessToken);
  switch (result.status) {
    case "ok":
      return NextResponse.json(result.me, { headers: { "cache-control": "no-store" } });
    case "unauthenticated":
      await getSessionStore().destroy(session.id);
      return problem(401, "session_expired");
    default:
      return problem(503, "service_unavailable");
  }
}
