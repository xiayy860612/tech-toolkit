/** @jest-environment node */
import { NextRequest } from "next/server";
import { setupServer } from "msw/node";
import { POST } from "@/app/auth/logout/route";
import { isSameOrigin } from "@/lib/security/same-origin";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { IDP_LOGOUT, createServiceStub } from "../support/msw/service";

const svc = createServiceStub();
const server = setupServer();
beforeAll(() => {
  server.use(...(svc.handlers as never[]));
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  svc.mode = "ok";
  svc.logoutRequests.length = 0;
  svc.sessions.clear();
  svc.sessions.set("sid-1", "user-1");
  jest.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => server.close());

const GOOD = { origin: "http://localhost:3000", "sec-fetch-site": "same-origin", "x-requested-with": "platform-web" };

const call = (headers: Record<string, string>, sid?: string, url = "http://localhost:3000/auth/logout") =>
  POST(new NextRequest(url, { method: "POST", headers: { ...headers, ...(sid ? { cookie: `${SESSION_COOKIE}=${sid}` } : {}) } }));

const auditEvents = () => (console.info as jest.Mock).mock.calls.map((c) => JSON.parse(c[0] as string));

describe("POST /auth/logout 成功", () => {
  it("让 service 销毁会话、清除 cookie、跳转 IdP end_session（回跳固定）", async () => {
    const res = await call(GOOD, "sid-1", "http://localhost:3000/auth/logout?post_logout_redirect_uri=https://evil.example");
    expect(res.status).toBe(200);
    const { redirectUrl } = await res.json();
    const u = new URL(redirectUrl);
    expect(`${u.origin}${u.pathname}`).toBe(IDP_LOGOUT);
    expect(u.searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:3000/");
    expect(redirectUrl).not.toContain("evil");
    expect(svc.logoutRequests).toEqual([{ authorization: "Session sid-1", body: { postLogoutRedirectUri: "http://localhost:3000/" } }]);
    expect(svc.sessions.has("sid-1")).toBe(false);
    const c = res.cookies.get(SESSION_COOKIE)!;
    expect(c.value).toBe("");
    expect(c.maxAge).toBe(0);
  });

  it("请求头里的 Host / X-Forwarded-* 不影响回跳地址", async () => {
    const res = await call({ ...GOOD, "x-forwarded-host": "evil.example", host: "evil.example" }, "sid-1");
    expect(new URL((await res.json()).redirectUrl).searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:3000/");
  });

  it("记录 logout 审计事件，不含会话 id", async () => {
    await call(GOOD, "sid-1");
    const rec = auditEvents().find((r) => r.event === "logout")!;
    expect(rec).toMatchObject({ event: "logout" });
    expect(rec.reason).toBeUndefined();
    expect(JSON.stringify(auditEvents())).not.toContain("sid-1");
  });
});

describe("POST /auth/logout 幂等与失败", () => {
  it("未登录（无 cookie）→ 200 且 redirectUrl 为 /login，不调用 service", async () => {
    const res = await call(GOOD);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ redirectUrl: "/login" });
    expect(svc.logoutRequests).toEqual([]);
  });

  it("会话 id 在 service 里已不存在 → 仍 200（service 幂等），并清除 cookie", async () => {
    const res = await call(GOOD, "forged");
    expect(res.status).toBe(200);
    expect(new URL((await res.json()).redirectUrl).origin).toBe("https://idp.test");
    expect(res.cookies.get(SESSION_COOKIE)!.maxAge).toBe(0);
  });

  it.each(["down", "server_error", "bad_request"] as const)(
    "service %s → 仍清除 cookie 并回 /login，不让用户卡在已登录状态；审计记原因",
    async (mode) => {
      svc.mode = mode;
      const res = await call(GOOD, "sid-1");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ redirectUrl: "/login" });
      expect(res.cookies.get(SESSION_COOKIE)!.maxAge).toBe(0);
      expect(auditEvents().find((r) => r.event === "logout")).toMatchObject({ reason: "service_unavailable" });
    },
  );
});

describe("POST /auth/logout CSRF 防护", () => {
  it.each([
    ["缺 X-Requested-With", { origin: GOOD.origin, "sec-fetch-site": "same-origin" }],
    ["X-Requested-With 值错误", { ...GOOD, "x-requested-with": "XMLHttpRequest" }],
    ["跨站 Origin", { ...GOOD, origin: "https://evil.example" }],
    ["Sec-Fetch-Site=cross-site", { ...GOOD, "sec-fetch-site": "cross-site" }],
    ["Sec-Fetch-Site=same-site", { ...GOOD, "sec-fetch-site": "same-site" }],
    ["Origin 与 Sec-Fetch-Site 都缺", { "x-requested-with": "platform-web" }],
  ])("%s → 403 csrf_failed，会话不受影响", async (_n, headers) => {
    const res = await call(headers, "sid-1");
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(await res.json()).toMatchObject({ status: 403, code: "csrf_failed" });
    expect(svc.sessions.has("sid-1")).toBe(true); // 会话不受影响
  });
});

describe("isSameOrigin", () => {
  const req = (h: Record<string, string>) => new Request("http://localhost:3000/x", { headers: h });
  it("只有 Sec-Fetch-Site=same-origin（无 Origin）也接受", () => {
    expect(isSameOrigin(req({ "sec-fetch-site": "same-origin" }), "http://localhost:3000")).toBe(true);
  });
  it("只有匹配的 Origin（无 Sec-Fetch-Site）也接受", () => {
    expect(isSameOrigin(req({ origin: "http://localhost:3000" }), "http://localhost:3000")).toBe(true);
  });
  it("Origin: null 拒绝", () => {
    expect(isSameOrigin(req({ origin: "null" }), "http://localhost:3000")).toBe(false);
  });
});
