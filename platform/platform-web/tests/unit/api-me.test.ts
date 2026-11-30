/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/me/route";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";
import { ME, SERVICE_URL, VALID_TOKEN, serviceHandlers } from "../support/msw/service";

const server = setupServer(serviceHandlers.me);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

async function call(accessToken: string) {
  const s = await getSessionStore().create({
    sub: "user-1",
    createdAt: new Date().toISOString(),
    lastAccessedAt: new Date().toISOString(),
    accessToken,
    accessTokenExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    refreshToken: "rt-secret",
    idToken: "idt-secret",
  });
  const res = await GET(new NextRequest("http://localhost:3000/api/me", { headers: { cookie: `${SESSION_COOKIE}=${s.id}` } }));
  return { res, sid: s.id };
}

describe("GET /api/me", () => {
  it("代理 service，返回契约字段，不泄露令牌", async () => {
    const { res } = await call(VALID_TOKEN);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual(ME);
    for (const secret of [VALID_TOKEN, "rt-secret", "idt-secret"]) expect(text).not.toContain(secret);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("service 判令牌无效(401) → 401 session_expired，并作废会话", async () => {
    const { res, sid } = await call("revoked");
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "session_expired" });
    expect(await getSessionStore().get(sid)).toBeNull();
  });

  it("service 5xx / 网络错误 → 503 service_unavailable，会话保留", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => HttpResponse.error()));
    const { res, sid } = await call(VALID_TOKEN);
    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(await res.json()).toMatchObject({ status: 503, code: "service_unavailable" });
    expect(await getSessionStore().get(sid)).not.toBeNull();
  });
});
