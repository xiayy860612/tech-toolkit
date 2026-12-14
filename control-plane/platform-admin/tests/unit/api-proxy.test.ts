/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { DELETE, GET, PATCH, POST, PUT } from "@/app/api/[...path]/route";
import { getSessionStore } from "@/lib/session/store";
import { createTenantManagerStub } from "../support/msw/tenant-manager";
import { loginSession, sessionCookie } from "../support/login";

const BASE = "http://localhost:3000";
const UUID = "123e4567-e89b-12d3-a456-426614174000";
const UUID2 = "223e4567-e89b-12d3-a456-426614174000";
const csrf = { origin: BASE, "sec-fetch-site": "same-origin", "x-requested-with": "platform-admin" };

describe("/api/* 代理", () => {
  let tm: Awaited<ReturnType<typeof createTenantManagerStub>>;
  const server = setupServer();
  beforeAll(async () => {
    tm = await createTenantManagerStub();
    server.use(...(tm.handlers as never[]));
    server.listen({ onUnhandledRequest: "error" });
    jest.spyOn(console, "info").mockImplementation(() => {});
  });
  beforeEach(() => {
    tm.failNext = null;
    tm.nextApiNetworkError = false;
    tm.apiCalls.length = 0;
    tm.tokenMode = "ok";
  });
  afterAll(() => server.close());

  type Handler = typeof GET;
  const call = (h: Handler, method: string, path: string, opts: { sid?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const headers: Record<string, string> = { ...(opts.sid ? { cookie: sessionCookie(opts.sid) } : {}), ...opts.headers };
    const req = new NextRequest(`${BASE}/api/${path}`, { method, headers, body: opts.body });
    return h(req, { params: Promise.resolve({ path: path.split("?")[0].split("/") }) });
  };

  it("未登录 → 401 unauthenticated", async () => {
    const res = await call(GET, "GET", "users");
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "unauthenticated" });
  });

  it("会话失效 → 401 session_expired 并清除 cookie", async () => {
    const res = await call(GET, "GET", "me", { sid: "gone" });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "session_expired" });
    expect(res.cookies.get("pa_sid")).toMatchObject({ value: "", maxAge: 0 });
  });

  it("GET：附带 Bearer，只转发白名单查询参数，响应原样返回；令牌不出现在响应里", async () => {
    const sid = await loginSession(tm);
    tm.users.push({ id: "id-1", username: "carol", email: "c@x.io", displayName: "Carol", status: "ACTIVE", platformRoles: [], createdAt: "2026-01-01T00:00:00Z" });
    const res = await call(GET, "GET", "users?q=car&page=0&evil=1&size=5", { sid });
    expect(res.status).toBe(200);
    expect((await res.json()).items).toHaveLength(1);
    expect(tm.apiCalls[0]).toMatchObject({ path: "/users", search: "?q=car&page=0&size=5" });
    expect(tm.apiCalls[0].authorization).toMatch(/^Bearer /);
    expect(JSON.stringify([...res.headers])).not.toMatch(/Bearer|at-\d/);
  });

  it("变更请求缺少同源/自定义头 → 403 csrf_failed，且不会转发", async () => {
    const sid = await loginSession(tm);
    const body = JSON.stringify({ username: "dave" });
    for (const headers of [{} as Record<string, string>, { ...csrf, "x-requested-with": "" }, { ...csrf, origin: "http://evil.test" }, { "x-requested-with": "platform-admin" }]) {
      const res = await call(POST, "POST", "users", { sid, headers, body });
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: "csrf_failed" });
    }
    expect(tm.apiCalls).toHaveLength(0);
  });

  it("POST 转发 JSON 正文；上游 409 的状态与 problem+json 原样透传", async () => {
    const sid = await loginSession(tm);
    const body = JSON.stringify({ username: "erin", email: "e@x.io", displayName: "Erin", password: "long-enough-pass" });
    const created = await call(POST, "POST", "users", { sid, headers: csrf, body });
    expect(created.status).toBe(201);
    expect(tm.apiCalls.at(-1)).toMatchObject({ contentType: "application/json", body });
    const dup = await call(POST, "POST", "users", { sid, headers: csrf, body });
    expect(dup.status).toBe(409);
    expect(dup.headers.get("content-type")).toBe("application/problem+json");
    expect(await dup.json()).toMatchObject({ detail: "用户名已被使用" });
  });

  it("DELETE 成员 → 204 无正文；PUT / PATCH 路径通过白名单", async () => {
    const sid = await loginSession(tm);
    const del = await call(DELETE, "DELETE", `tenants/${UUID}/members/${UUID2}`, { sid, headers: csrf });
    expect(del.status).toBe(204);
    expect(await del.text()).toBe("");
    server.use(
      http.put(`http://tm.test/api/v1/users/${UUID}/status`, () => HttpResponse.json({ ok: 1 })),
      http.patch(`http://tm.test/api/v1/tenants/${UUID}`, () => HttpResponse.json({ ok: 2 })),
    );
    expect((await call(PUT, "PUT", `users/${UUID}/status`, { sid, headers: csrf, body: "{}" })).status).toBe(200);
    expect((await call(PATCH, "PATCH", `tenants/${UUID}`, { sid, headers: csrf, body: "{}" })).status).toBe(200);
    server.resetHandlers(...(tm.handlers as never[]));
  });

  it("不在白名单的路径 → 404；路径存在但方法不允许 → 405；非 UUID 的 id → 404", async () => {
    const sid = await loginSession(tm);
    expect((await call(GET, "GET", "admin/secret", { sid })).status).toBe(404);
    expect((await call(GET, "GET", `users/..%2Fme`, { sid })).status).toBe(404);
    expect((await call(GET, "GET", "users/not-a-uuid", { sid })).status).toBe(404);
    const res = await call(DELETE, "DELETE", "users", { sid, headers: csrf });
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toMatch(/GET/);
    expect(tm.apiCalls).toHaveLength(0);
  });

  it("上游不可达 → 503；上游 401（令牌被撤销）续期后重试对调用方透明", async () => {
    const sid = await loginSession(tm);
    tm.nextApiNetworkError = true;
    const down = await call(GET, "GET", "me", { sid });
    expect(down.status).toBe(503);
    expect(await down.json()).toMatchObject({ code: "service_unavailable" });
    tm.invalidateAccessTokens();
    expect((await call(GET, "GET", "me", { sid })).status).toBe(200);
  });

  it("正文过大 → 413", async () => {
    const sid = await loginSession(tm);
    const res = await call(POST, "POST", "users", { sid, headers: csrf, body: "x".repeat(70_000) });
    expect(res.status).toBe(413);
  });

  it("续期被拒（用户被停用）→ 401 并销毁会话", async () => {
    const sid = await loginSession(tm);
    tm.invalidateAccessTokens();
    tm.invalidateRefreshTokens();
    const res = await call(GET, "GET", "me", { sid });
    expect(res.status).toBe(401);
    expect(getSessionStore().get(sid)).toBeUndefined();
  });
});
