import "server-only";
import { NextResponse } from "next/server";

export type ProblemCode =
  | "unauthenticated"
  | "session_expired"
  | "csrf_failed"
  | "service_unavailable"
  | "not_found"
  | "method_not_allowed"
  | "payload_too_large";

const TITLES: Record<number, string> = {
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  413: "Payload Too Large",
  503: "Service Unavailable",
};

/** BFF 自身的 RFC 9457 problem+json，不含令牌与内部细节 */
export function problem(status: 401 | 403 | 404 | 405 | 413 | 503, code: ProblemCode): NextResponse {
  return NextResponse.json(
    { type: "about:blank", title: TITLES[status], status, code },
    { status, headers: { "content-type": "application/problem+json", "cache-control": "no-store" } },
  );
}
