import "server-only";
import { NextResponse } from "next/server";

export type ProblemCode = "unauthenticated" | "session_expired" | "csrf_failed" | "service_unavailable";

const TITLES: Record<number, string> = { 401: "Unauthorized", 403: "Forbidden", 503: "Service Unavailable" };

/** RFC 9457 problem+json，不含令牌与内部细节 */
export function problem(status: 401 | 403 | 503, code: ProblemCode): NextResponse {
  return NextResponse.json(
    { type: "about:blank", title: TITLES[status], status, code },
    { status, headers: { "content-type": "application/problem+json", "cache-control": "no-store" } },
  );
}
