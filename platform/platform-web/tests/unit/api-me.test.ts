/** @jest-environment node */
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/me/route";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { ME, createServiceStub } from "../support/msw/service";

const svc = createServiceStub();
const server = setupServer();
beforeAll(() => {
  server.use(...(svc.handlers as never[]));
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  svc.meMode = "ok";
  svc.meRequests.length = 0;
  svc.sessions.set("sid-1", "user-1");
  jest.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => server.close());

const call = (sid?: string) =>
  GET(new NextRequest("http://localhost:3000/api/me", { headers: sid ? { cookie: `${SESSION_COOKIE}=${sid}` } : {} }));

describe("GET /api/me", () => {
  it("用会话 id 代理 service，返回契约字段", async () => {
    const res = await call("sid-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(ME);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(svc.meRequests).toEqual(["Session sid-1"]);
  });

  it("无会话 cookie → 401 unauthenticated，且不调用 service", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(await res.json()).toMatchObject({ status: 401, code: "unauthenticated" });
    expect(svc.meRequests).toEqual([]);
  });

  it("service 判会话无效(401：过期/被销毁/续期被拒) → 401 session_expired，清除 cookie，记审计", async () => {
    svc.expire("sid-1");
    const res = await call("sid-1");
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "session_expired" });
    const c = res.cookies.get(SESSION_COOKIE)!;
    expect(c.value).toBe("");
    expect(c.maxAge).toBe(0);
    const rec = (console.info as jest.Mock).mock.calls.map((x) => JSON.parse(x[0] as string)).find((r) => r.event === "session_expired");
    expect(rec).toMatchObject({ event: "session_expired", reason: "service_rejected" });
  });

  it("service 5xx / 网络错误 → 503 service_unavailable，会话 cookie 不动", async () => {
    for (const mode of ["down", "server_error"] as const) {
      svc.meMode = mode;
      const res = await call("sid-1");
      expect(res.status).toBe(503);
      expect(res.headers.get("content-type")).toContain("application/problem+json");
      expect(await res.json()).toMatchObject({ status: 503, code: "service_unavailable" });
      expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
    }
  });
});
