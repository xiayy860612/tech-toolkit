/** @jest-environment node */
import { NextRequest } from "next/server";
import { setupServer } from "msw/node";
import { POST } from "@/app/auth/logout/route";
import { isSameOrigin } from "@/lib/security/same-origin";
import { resetOidcConfigCache } from "@/lib/oidc/client";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";
import { ISSUER, createKeycloakStub } from "../support/msw/keycloak";

let kc: Awaited<ReturnType<typeof createKeycloakStub>>;
const server = setupServer();
beforeAll(async () => {
  kc = await createKeycloakStub();
  server.use(...kc.handlers);
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  kc.mode = "ok";
  resetOidcConfigCache();
  jest.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => server.close());

const GOOD = { origin: "http://localhost:3000", "sec-fetch-site": "same-origin", "x-requested-with": "platform-web" };

const newSession = () =>
  getSessionStore().create({
    sub: "user-1",
    createdAt: new Date().toISOString(),
    lastAccessedAt: new Date().toISOString(),
    accessToken: "at-secret",
    accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    refreshToken: "rt-secret",
    idToken: "idt-secret",
  });

const call = (headers: Record<string, string>, sid?: string, url = "http://localhost:3000/auth/logout") =>
  POST(new NextRequest(url, { method: "POST", headers: { ...headers, ...(sid ? { cookie: `${SESSION_COOKIE}=${sid}` } : {}) } }));

describe("POST /auth/logout 成功", () => {
  it("销毁会话、清除 cookie、返回 Keycloak end_session 地址（固定回跳）", async () => {
    const s = await newSession();
    const res = await call(GOOD, s.id, "http://localhost:3000/auth/logout?post_logout_redirect_uri=https://evil.example");
    expect(res.status).toBe(200);
    const { redirectUrl } = await res.json();
    const u = new URL(redirectUrl);
    expect(`${u.origin}${u.pathname}`).toBe(`${ISSUER}/protocol/openid-connect/logout`);
    expect(u.searchParams.get("id_token_hint")).toBe("idt-secret");
    expect(u.searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:3000/");
    expect(redirectUrl).not.toContain("evil");
    expect(await getSessionStore().get(s.id)).toBeNull();
    const c = res.cookies.get(SESSION_COOKIE)!;
    expect(c.value).toBe("");
    expect(c.maxAge).toBe(0);
  });

  it("退出后回跳仍固定为 {PLATFORM_BASE_URL}/（由其落到登录页）", async () => {
    const s = await newSession();
    const res = await call(GOOD, s.id);
    expect(new URL((await res.json()).redirectUrl).searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:3000/");
  });

  it("请求头里的 Host / X-Forwarded-* 不影响回跳地址", async () => {
    const s = await newSession();
    const res = await call({ ...GOOD, "x-forwarded-host": "evil.example", host: "evil.example" }, s.id);
    expect(new URL((await res.json()).redirectUrl).searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:3000/");
  });

  it("记录 logout 审计事件，不含令牌", async () => {
    const s = await newSession();
    await call(GOOD, s.id);
    const line = (console.info as jest.Mock).mock.calls.map((c) => c[0] as string).find((l) => l.includes("logout"))!;
    expect(JSON.parse(line)).toMatchObject({ event: "logout", sub: "user-1" });
    for (const t of ["at-secret", "rt-secret", "idt-secret"]) expect(line).not.toContain(t);
  });

  it("会话没有 idToken 时不带 id_token_hint", async () => {
    const s = await getSessionStore().create({
      sub: "u", createdAt: new Date().toISOString(), lastAccessedAt: new Date().toISOString(),
      accessToken: "a", accessTokenExpiresAt: new Date().toISOString(),
    });
    const res = await call(GOOD, s.id);
    expect(new URL((await res.json()).redirectUrl).searchParams.has("id_token_hint")).toBe(false);
  });
});

describe("POST /auth/logout 幂等与失败", () => {
  it.each([undefined, "forged"])("未登录(sid=%s) → 200 且 redirectUrl 为 /login", async (sid) => {
    const res = await call(GOOD, sid);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ redirectUrl: "/login" });
  });

  it("Keycloak 不可达 → 503 service_unavailable，会话保留", async () => {
    const s = await newSession();
    kc.mode = "down";
    const res = await call(GOOD, s.id);
    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(await res.json()).toMatchObject({ code: "service_unavailable" });
    expect(await getSessionStore().get(s.id)).not.toBeNull();
  });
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
    const s = await newSession();
    const res = await call(headers, s.id);
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(await res.json()).toMatchObject({ status: 403, code: "csrf_failed" });
    expect(await getSessionStore().get(s.id)).not.toBeNull();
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
