import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logAudit, requestIdOf } from "@/lib/audit";
import { getConfig } from "@/lib/config";
import { problem } from "@/lib/problem";
import { isSameOrigin } from "@/lib/security/same-origin";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";
import { forward } from "@/lib/service-client";

const ID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

/** BFF 允许转发的 tenant-manager 接口白名单（契约 /api/v1）：未列出的路径一律 404，不做通配代理 */
const ROUTES: { methods: string[]; pattern: RegExp }[] = [
  { methods: ["GET"], pattern: /^\/me$/ },
  { methods: ["GET", "POST"], pattern: /^\/users$/ },
  { methods: ["GET", "PATCH"], pattern: new RegExp(`^/users/${ID}$`) },
  { methods: ["PUT"], pattern: new RegExp(`^/users/${ID}/(status|password|platform-roles)$`) },
  { methods: ["GET"], pattern: new RegExp(`^/users/${ID}/tenants$`) },
  { methods: ["GET", "POST"], pattern: /^\/tenants$/ },
  { methods: ["GET", "PATCH"], pattern: new RegExp(`^/tenants/${ID}$`) },
  { methods: ["PUT"], pattern: new RegExp(`^/tenants/${ID}/status$`) },
  { methods: ["GET", "POST"], pattern: new RegExp(`^/tenants/${ID}/members$`) },
  { methods: ["DELETE"], pattern: new RegExp(`^/tenants/${ID}/members/${ID}$`) },
];

const QUERY_KEYS = ["q", "status", "page", "size"];
const MAX_BODY_BYTES = 64 * 1024;

/** 把浏览器的 /api/* 请求附带服务端持有的 Bearer 转发给 tenant-manager，状态码与 problem+json 原样透传 */
export async function handleProxy(request: NextRequest, segments: string[]): Promise<NextResponse> {
  const config = getConfig();
  const path = `/${segments.join("/")}`;
  const method = request.method.toUpperCase();

  const matched = ROUTES.filter((r) => r.pattern.test(path));
  if (matched.length === 0) return problem(404, "not_found");
  const allowed = matched.flatMap((r) => r.methods);
  if (!allowed.includes(method)) {
    const res = problem(405, "method_not_allowed");
    res.headers.set("allow", allowed.join(", "));
    return res;
  }

  const mutating = method !== "GET";
  if (mutating && (!isSameOrigin(request, config.baseUrl) || request.headers.get("x-requested-with") !== "platform-admin")) {
    return problem(403, "csrf_failed");
  }

  let body: string | undefined;
  if (mutating) {
    body = await request.text();
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) return problem(413, "payload_too_large");
  }

  const qs = new URLSearchParams();
  if (!mutating) for (const k of QUERY_KEYS) for (const v of request.nextUrl.searchParams.getAll(k)) qs.append(k, v);
  const sid = request.cookies.get(SESSION_COOKIE)?.value;
  const r = await forward(sid, { method, path, search: qs.size > 0 ? `?${qs.toString()}` : "", body: body || undefined });

  if (r.kind === "session") {
    if (r.reason === "none") return problem(401, "unauthenticated");
    logAudit({ event: "session_expired", reason: "proxy", requestId: requestIdOf(request) });
    const res = problem(401, "session_expired");
    res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(config), maxAge: 0 });
    return res;
  }
  if (r.kind === "unavailable") return problem(503, "service_unavailable");

  return new NextResponse(r.status === 204 ? null : r.body, {
    status: r.status,
    headers: { ...(r.contentType ? { "content-type": r.contentType } : {}), "cache-control": "no-store" },
  });
}
