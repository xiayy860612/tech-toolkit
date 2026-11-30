/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { cookies, headers } from "next/headers";
import { GET as apiMe } from "@/app/api/me/route";
import { ensureFreshToken } from "@/lib/oidc/refresh";
import { resetOidcConfigCache } from "@/lib/oidc/client";
import { requireSession } from "@/lib/session/current";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";
import { createKeycloakStub, ISSUER } from "../support/msw/keycloak";
import { ME, SERVICE_URL } from "../support/msw/service";

jest.mock("next/headers", () => ({ cookies: jest.fn(), headers: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

let kc: Awaited<ReturnType<typeof createKeycloakStub>>;
let seenAuth: string[] = [];
const server = setupServer();
const baseHandlers = () => [
  ...kc.handlers,
  http.get(`${SERVICE_URL}/api/v1/me`, ({ request }) => {
    seenAuth.push(request.headers.get("authorization") ?? "");
    return HttpResponse.json(ME);
  }),
];
beforeAll(async () => {
  kc = await createKeycloakStub();
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  server.resetHandlers(...baseHandlers());
  kc.mode = "ok";
  kc.tokenRequests = [];
  kc.refreshTokens.add("rt-old");
  seenAuth = [];
  resetOidcConfigCache();
  jest.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => server.close());

const create = (expiresInMs: number, refreshToken: string | null = "rt-old") =>
  getSessionStore().create({
    sub: "user-1",
    createdAt: new Date().toISOString(),
    lastAccessedAt: new Date().toISOString(),
    accessToken: "at-old",
    accessTokenExpiresAt: new Date(Date.now() + expiresInMs).toISOString(),
    refreshToken: refreshToken ?? undefined,
  });

describe("ensureFreshToken", () => {
  it("访问令牌还剩 > 30 秒：不续期", async () => {
    const s = await create(31_000);
    const r = await ensureFreshToken(s);
    expect(r.status).toBe("ok");
    expect(kc.tokenRequests).toHaveLength(0);
  });

  it("访问令牌 30 秒内将过期：用 refresh token 续期并更新会话（含新 refresh token）", async () => {
    const s = await create(30_000);
    const r = await ensureFreshToken(s);
    expect(r.status).toBe("ok");
    expect(kc.tokenRequests).toHaveLength(1);
    expect(kc.tokenRequests[0].get("grant_type")).toBe("refresh_token");
    expect(kc.tokenRequests[0].get("refresh_token")).toBe("rt-old");
    const stored = (await getSessionStore().get(s.id))!;
    expect(stored.accessToken).not.toBe("at-old");
    expect(stored.refreshToken).toMatch(/^rt-\d+$/);
    expect(Date.parse(stored.accessTokenExpiresAt)).toBeGreaterThan(Date.now() + 200_000);
    if (r.status === "ok") expect(r.session.accessToken).toBe(stored.accessToken);
  });

  it("续期响应未返回新 refresh token 时保留旧值", async () => {
    server.use(
      http.post(`${ISSUER}/protocol/openid-connect/token`, () =>
        HttpResponse.json({ access_token: "at-new", token_type: "Bearer", expires_in: 300 }),
      ),
    );
    const s = await create(1_000);
    await ensureFreshToken(s);
    const stored = (await getSessionStore().get(s.id))!;
    expect(stored.accessToken).toBe("at-new");
    expect(stored.refreshToken).toBe("rt-old");
  });

  it("invalid_grant → rejected，会话销毁并记录 session_expired(refresh_rejected)", async () => {
    kc.mode = "invalid_grant";
    const s = await create(1_000);
    expect(await ensureFreshToken(s)).toEqual({ status: "rejected" });
    expect(await getSessionStore().get(s.id)).toBeNull();
    const rec = (console.info as jest.Mock).mock.calls.map((c) => JSON.parse(c[0])).find((r) => r.event === "session_expired");
    expect(rec).toMatchObject({ sub: "user-1", reason: "refresh_rejected" });
  });

  it("令牌已过期且没有 refresh token → rejected", async () => {
    const s = await create(-1_000, null);
    expect(await ensureFreshToken(s)).toEqual({ status: "rejected" });
    expect(await getSessionStore().get(s.id)).toBeNull();
  });

  it("Keycloak 不可达 → unavailable，会话保留；恢复后下一次正常（SC-011）", async () => {
    kc.mode = "down";
    const s = await create(1_000);
    expect(await ensureFreshToken(s)).toEqual({ status: "unavailable" });
    expect(await getSessionStore().get(s.id)).not.toBeNull();
    kc.mode = "ok";
    expect((await ensureFreshToken((await getSessionStore().get(s.id))!)).status).toBe("ok");
  });

  it("Keycloak 5xx → unavailable，会话保留", async () => {
    kc.mode = "server_error";
    const s = await create(1_000);
    expect(await ensureFreshToken(s)).toEqual({ status: "unavailable" });
    expect(await getSessionStore().get(s.id)).not.toBeNull();
  });

  it("同一会话并发请求只续期一次，其余等待其结果", async () => {
    const s = await create(1_000);
    const [a, b, c] = await Promise.all([ensureFreshToken(s), ensureFreshToken(s), ensureFreshToken(s)]);
    expect(kc.tokenRequests).toHaveLength(1);
    expect([a.status, b.status, c.status]).toEqual(["ok", "ok", "ok"]);
  });
});

describe("续期接入 /api/me 与页面守卫", () => {
  const callMe = (sid: string) =>
    apiMe(new NextRequest("http://localhost:3000/api/me", { headers: { cookie: `${SESSION_COOKIE}=${sid}` } }));

  it("/api/me 先续期，再用新的访问令牌调用 service", async () => {
    const s = await create(5_000);
    const res = await callMe(s.id);
    expect(res.status).toBe(200);
    const stored = (await getSessionStore().get(s.id))!;
    expect(seenAuth).toEqual([`Bearer ${stored.accessToken}`]);
    expect(stored.accessToken).not.toBe("at-old");
  });

  it("续期被拒 → 401 session_expired，会话销毁，不再调用 service", async () => {
    kc.mode = "invalid_grant";
    const s = await create(5_000);
    const res = await callMe(s.id);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "session_expired" });
    expect(await getSessionStore().get(s.id)).toBeNull();
    expect(seenAuth).toHaveLength(0);
  });

  it("Keycloak 不可达 → 503 service_unavailable，会话保留；恢复后正常", async () => {
    kc.mode = "down";
    const s = await create(5_000);
    const res = await callMe(s.id);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "service_unavailable" });
    expect(await getSessionStore().get(s.id)).not.toBeNull();
    kc.mode = "ok";
    expect((await callMe(s.id)).status).toBe(200);
  });

  it("service 返回 401 → 同样视为会话失效（统一路径，记录 session_expired）", async () => {
    server.use(http.get(`${SERVICE_URL}/api/v1/me`, () => new HttpResponse(null, { status: 401 })));
    const s = await create(300_000);
    const res = await callMe(s.id);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "session_expired" });
    expect(await getSessionStore().get(s.id)).toBeNull();
    const rec = (console.info as jest.Mock).mock.calls.map((c) => JSON.parse(c[0])).find((r) => r.event === "session_expired");
    expect(rec.reason).toBe("service_rejected");
  });

  it("页面守卫：续期被拒 → 302 /auth/login?returnTo=…", async () => {
    kc.mode = "invalid_grant";
    const s = await create(5_000);
    (cookies as jest.Mock).mockResolvedValue({ get: () => ({ value: s.id }) });
    (headers as jest.Mock).mockResolvedValue(new Headers({ "x-pathname": "/users" }));
    await expect(requireSession()).rejects.toThrow("NEXT_REDIRECT /auth/login?returnTo=%2Fusers");
  });

  it("页面守卫：Keycloak 暂不可达时不踢人，仍渲染（由前端 503 提示重试）", async () => {
    kc.mode = "down";
    const s = await create(5_000);
    (cookies as jest.Mock).mockResolvedValue({ get: () => ({ value: s.id }) });
    (headers as jest.Mock).mockResolvedValue(new Headers({ "x-pathname": "/" }));
    await expect(requireSession()).resolves.toMatchObject({ id: s.id });
  });
});
