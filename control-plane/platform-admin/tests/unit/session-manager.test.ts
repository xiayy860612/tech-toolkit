/** @jest-environment node */
import { setupServer } from "msw/node";
import { getConfig } from "@/lib/config";
import { challengeS256, randomToken } from "@/lib/oidc/pkce";
import { buildAuthorizationUrl, exchangeCode } from "@/lib/oidc/client";
import { createSession, destroySession, getSession } from "@/lib/session/manager";
import { getSessionStore } from "@/lib/session/store";
import { createTenantManagerStub } from "../support/msw/tenant-manager";

describe("session manager", () => {
  let tm: Awaited<ReturnType<typeof createTenantManagerStub>>;
  const server = setupServer();
  beforeAll(async () => {
    tm = await createTenantManagerStub();
    server.use(...(tm.handlers as never[]));
    server.listen({ onUnhandledRequest: "error" });
  });
  beforeEach(() => {
    tm.tokenMode = "ok";
    tm.ttl = 300;
    tm.tokenRequests.length = 0;
  });
  afterAll(() => server.close());

  /** 走一遍真实的授权码换令牌，再建会话；ttl 控制 access token 剩余秒数 */
  async function login(ttl = 300) {
    tm.ttl = ttl;
    const verifier = randomToken();
    const nonce = randomToken();
    const url = buildAuthorizationUrl(getConfig(), { state: "s", nonce, challenge: challengeS256(verifier) });
    const tokens = await exchangeCode(getConfig(), { code: tm.authorize(url), verifier });
    tm.tokenRequests.length = 0;
    tm.ttl = 300;
    return createSession(tokens, "u-admin");
  }
  const refreshCalls = () => tm.tokenRequests.filter((r) => r.form.get("grant_type") === "refresh_token").length;

  it("无 sid → none；未知 sid → expired", async () => {
    expect(await getSession(undefined)).toEqual({ status: "none" });
    expect(await getSession("nope")).toEqual({ status: "expired" });
  });

  it("access token 剩余 > 30 秒：不刷新", async () => {
    const sid = await login(300);
    const r = await getSession(sid);
    expect(r.status).toBe("ok");
    expect(refreshCalls()).toBe(0);
  });

  it("剩余 < 30 秒：刷新并保存轮换后的 refresh token", async () => {
    const sid = await login(20);
    const before = { ...getSessionStore().get(sid)! };
    const r = await getSession(sid);
    expect(r.status).toBe("ok");
    const after = getSessionStore().get(sid)!;
    expect(after.accessToken).not.toBe(before.accessToken);
    expect(after.refreshToken).not.toBe(before.refreshToken);
    expect(tm.liveRefreshTokens()).toContain(after.refreshToken);
    expect(tm.liveRefreshTokens()).not.toContain(before.refreshToken);
    expect(after.accessExpiresAt).toBeGreaterThan(Date.now() + 200_000);
  });

  it("并发请求单飞：同一会话只刷新一次（轮换后重放旧 refresh token 会被拒）", async () => {
    const sid = await login(10);
    const results = await Promise.all(Array.from({ length: 6 }, () => getSession(sid)));
    expect(results.every((r) => r.status === "ok")).toBe(true);
    expect(refreshCalls()).toBe(1);
    expect(new Set(results.map((r) => (r.status === "ok" ? r.session.accessToken : ""))).size).toBe(1);
  });

  it("刷新被拒绝（授权已撤销）→ 销毁会话 → expired", async () => {
    const sid = await login(10);
    tm.invalidateRefreshTokens();
    expect(await getSession(sid)).toEqual({ status: "expired" });
    expect(getSessionStore().get(sid)).toBeUndefined();
  });

  it("没有 refresh token 且临近过期 → expired", async () => {
    const sid = await login(300);
    getSessionStore().update(sid, { refreshToken: undefined, accessExpiresAt: Date.now() + 5_000 });
    expect(await getSession(sid)).toEqual({ status: "expired" });
  });

  it("令牌端点暂不可用：旧 access token 仍有效则继续使用；已过期则 unavailable 且保留会话", async () => {
    const sid = await login(10);
    tm.tokenMode = "down";
    expect((await getSession(sid)).status).toBe("ok");
    getSessionStore().update(sid, { accessExpiresAt: Date.now() - 1 });
    expect(await getSession(sid)).toEqual({ status: "unavailable" });
    expect(getSessionStore().get(sid)).toBeDefined();
    tm.tokenMode = "ok";
    expect((await getSession(sid)).status).toBe("ok"); // 恢复后自动正常
  });

  it("forceRefresh：即使未临近过期也刷新", async () => {
    const sid = await login(300);
    expect((await getSession(sid, { forceRefresh: true })).status).toBe("ok");
    expect(refreshCalls()).toBe(1);
  });

  it("destroySession 返回被销毁的会话（供退出时撤销令牌）；重复销毁返回 undefined", async () => {
    const sid = await login(300);
    expect(destroySession(sid)).toMatchObject({ sub: "u-admin" });
    expect(destroySession(sid)).toBeUndefined();
    expect(destroySession(undefined)).toBeUndefined();
  });
});
