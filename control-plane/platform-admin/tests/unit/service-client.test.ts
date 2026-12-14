/** @jest-environment node */
import { setupServer } from "msw/node";
import { callApi, forward } from "@/lib/service-client";
import { getMe, listTenants, listUsers } from "@/lib/service-client/api";
import { getSessionStore } from "@/lib/session/store";
import { createTenantManagerStub } from "../support/msw/tenant-manager";
import { loginSession } from "../support/login";

describe("service-client", () => {
  let tm: Awaited<ReturnType<typeof createTenantManagerStub>>;
  const server = setupServer();
  beforeAll(async () => {
    tm = await createTenantManagerStub();
    server.use(...(tm.handlers as never[]));
    server.listen({ onUnhandledRequest: "error" });
  });
  beforeEach(() => {
    tm.tokenMode = "ok";
    tm.failNext = null;
    tm.nextApiNetworkError = false;
    tm.apiCalls.length = 0;
    tm.users.length = 0;
  });
  afterAll(() => server.close());

  it("forward：附带 Bearer，路径加 /api/v1 前缀，原样返回状态与正文", async () => {
    const sid = await loginSession(tm);
    const r = await forward(sid, { method: "GET", path: "/me", search: "" });
    expect(r).toMatchObject({ kind: "response", status: 200 });
    expect(tm.apiCalls[0].authorization).toMatch(/^Bearer at-/);
    expect(tm.apiCalls[0].path).toBe("/me");
  });

  it("没有会话 / 会话过期", async () => {
    expect(await forward(undefined, { method: "GET", path: "/me" })).toEqual({ kind: "session", reason: "none" });
    expect(await forward("nope", { method: "GET", path: "/me" })).toEqual({ kind: "session", reason: "expired" });
  });

  it("上游 401：强制续期后重试一次，成功则对调用方透明", async () => {
    const sid = await loginSession(tm);
    tm.invalidateAccessTokens(); // refresh token 仍有效
    const r = await forward(sid, { method: "GET", path: "/me" });
    expect(r).toMatchObject({ kind: "response", status: 200 });
    expect(tm.apiCalls.filter((c) => c.path === "/me")).toHaveLength(2);
  });

  it("上游 401 且续期被拒（用户被停用/授权撤销）：销毁会话 → session expired", async () => {
    const sid = await loginSession(tm);
    tm.invalidateAccessTokens();
    tm.invalidateRefreshTokens();
    expect(await forward(sid, { method: "GET", path: "/me" })).toEqual({ kind: "session", reason: "expired" });
    expect(getSessionStore().get(sid)).toBeUndefined();
  });

  it("续期后仍 401：销毁会话", async () => {
    const sid = await loginSession(tm);
    tm.invalidateAccessTokens();
    // 令牌端点会发新令牌，但 API 仍拒绝：模拟 access token 刚签发就被判无效
    server.use(
      ...([
        (await import("msw")).http.get("http://tm.test/api/v1/me", () => new Response("{}", { status: 401 })),
      ] as never[]),
    );
    expect(await forward(sid, { method: "GET", path: "/me" })).toEqual({ kind: "session", reason: "expired" });
    expect(getSessionStore().get(sid)).toBeUndefined();
    server.resetHandlers(...(tm.handlers as never[]));
  });

  it("上游不可达 → unavailable，会话保留", async () => {
    const sid = await loginSession(tm);
    tm.nextApiNetworkError = true;
    expect(await forward(sid, { method: "GET", path: "/me" })).toEqual({ kind: "unavailable" });
    expect(getSessionStore().get(sid)).toBeDefined();
  });

  it("上游 401 后令牌端点暂不可用 → unavailable", async () => {
    const sid = await loginSession(tm);
    tm.invalidateAccessTokens();
    tm.tokenMode = "down";
    expect(await forward(sid, { method: "GET", path: "/me" })).toEqual({ kind: "unavailable" });
  });

  it("callApi：成功解析 JSON；problem 映射（409）；204 无正文", async () => {
    const sid = await loginSession(tm);
    const created = await callApi<{ id: string }>(sid, "POST", "/users", { body: { username: "bob", email: "b@x.io", displayName: "Bob", password: "x" } });
    expect(created).toMatchObject({ ok: true, status: 201 });
    const dup = await callApi(sid, "POST", "/users", { body: { username: "bob", email: "b@x.io", displayName: "Bob", password: "x" } });
    expect(dup).toMatchObject({ ok: false, status: 409, problem: { detail: "用户名已被使用" } });
    const del = await callApi(sid, "DELETE", "/tenants/t1/members/u1");
    expect(del).toEqual({ ok: true, status: 204, data: undefined });
    expect(tm.apiCalls.find((c) => c.method === "POST")!.contentType).toBe("application/json");
  });

  it("callApi：query 忽略 undefined；无会话 → 401 session_expired；不可达 → 503；非 JSON 错误体仍给出 problem", async () => {
    const sid = await loginSession(tm);
    await callApi(sid, "GET", "/users", { query: { q: "a", status: undefined, page: 2 } });
    expect(tm.apiCalls.at(-1)!.search).toBe("?q=a&page=2");
    expect(await callApi(undefined, "GET", "/me")).toMatchObject({ ok: false, status: 401, problem: { code: "unauthenticated" } });
    expect(await callApi("nope", "GET", "/me")).toMatchObject({ ok: false, status: 401, problem: { code: "session_expired" } });
    tm.nextApiNetworkError = true;
    expect(await callApi(sid, "GET", "/me")).toMatchObject({ ok: false, status: 503 });
    server.use(...([(await import("msw")).http.get("http://tm.test/api/v1/tenants", () => new Response("<html>", { status: 502 }))] as never[]));
    expect(await callApi(sid, "GET", "/tenants")).toMatchObject({ ok: false, status: 502, problem: { status: 502 } });
    server.resetHandlers(...(tm.handlers as never[]));
  });

  it("类型化封装：getMe、listUsers、listTenants 传递参数", async () => {
    const sid = await loginSession(tm);
    expect(await getMe(sid)).toMatchObject({ ok: true, data: { username: "admin" } });
    await listUsers(sid, { q: "x", status: "ACTIVE", page: 1, size: 10 });
    expect(tm.apiCalls.at(-1)!.search).toBe("?q=x&status=ACTIVE&page=1&size=10");
    server.use(...([(await import("msw")).http.get("http://tm.test/api/v1/tenants", () => Response.json({ items: [], page: 0, size: 20, total: 0 }))] as never[]));
    expect(await listTenants(sid, {})).toMatchObject({ ok: true, data: { total: 0 } });
    server.resetHandlers(...(tm.handlers as never[]));
  });
});
