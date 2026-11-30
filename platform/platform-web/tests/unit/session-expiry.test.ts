/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { cookies, headers } from "next/headers";
import { GET as apiMe } from "@/app/api/me/route";
import { resolveSession } from "@/lib/session/enforce";
import { requireSession } from "@/lib/session/current";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";
import { ME, SERVICE_URL } from "../support/msw/service";

jest.mock("next/headers", () => ({ cookies: jest.fn(), headers: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

const server = setupServer(http.get(`${SERVICE_URL}/api/v1/me`, () => HttpResponse.json(ME)));
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.parse("2026-01-01T00:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

let audit: jest.SpyInstance;
beforeEach(() => {
  audit = jest.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const create = () =>
  getSessionStore().create({
    sub: "user-1",
    createdAt: iso(T0),
    lastAccessedAt: iso(T0),
    accessToken: "at-secret",
    accessTokenExpiresAt: iso(T0 + 100 * HOUR), // 远未过期，避免触发续期
    refreshToken: "rt-secret",
  });

const auditRecords = () => audit.mock.calls.map((c) => JSON.parse(c[0] as string));

describe("resolveSession 空闲 / 绝对期", () => {
  it("空闲未满 30 分钟不失效，并重置 lastAccessedAt、不改 createdAt", async () => {
    const s = await create();
    const r = await resolveSession(s.id, { now: T0 + 29 * MIN + 59_000 });
    expect(r.status).toBe("ok");
    const stored = (await getSessionStore().get(s.id))!;
    expect(stored.lastAccessedAt).toBe(iso(T0 + 29 * MIN + 59_000));
    expect(stored.createdAt).toBe(iso(T0));
  });

  it("连续空闲 ≥ 30 分钟失效：销毁会话并记录 session_expired(idle)，日志不含令牌", async () => {
    const s = await create();
    const r = await resolveSession(s.id, { now: T0 + 30 * MIN, requestId: "req-1" });
    expect(r).toEqual({ status: "expired", reason: "idle" });
    expect(await getSessionStore().get(s.id)).toBeNull();
    const rec = auditRecords().find((x) => x.event === "session_expired");
    expect(rec).toMatchObject({ sub: "user-1", reason: "idle", requestId: "req-1" });
    expect(Object.keys(rec).sort()).toEqual(["event", "reason", "requestId", "sub", "ts"]);
    expect(JSON.stringify(rec)).not.toContain("secret");
  });

  it("持续操作时空闲计时被重置（每 20 分钟一次，跨过 30 分钟总时长仍有效）", async () => {
    const s = await create();
    for (const m of [20, 40, 60, 80]) expect((await resolveSession(s.id, { now: T0 + m * MIN })).status).toBe("ok");
  });

  it("创建满 8 小时失效，即使一直在操作", async () => {
    const s = await create();
    for (let m = 20; m < 8 * 60; m += 20) expect((await resolveSession(s.id, { now: T0 + m * MIN })).status).toBe("ok");
    const r = await resolveSession(s.id, { now: T0 + 8 * HOUR });
    expect(r).toEqual({ status: "expired", reason: "absolute" });
    expect(auditRecords().find((x) => x.event === "session_expired").reason).toBe("absolute");
  });

  it("绝对期与空闲同时满足时记为 absolute", async () => {
    const s = await create();
    expect(await resolveSession(s.id, { now: T0 + 9 * HOUR })).toEqual({ status: "expired", reason: "absolute" });
  });

  it("无 id 或未知 id → none", async () => {
    expect(await resolveSession(undefined)).toEqual({ status: "none" });
    expect(await resolveSession("nope")).toEqual({ status: "none" });
  });
});

describe("接入页面守卫与 /api/*", () => {
  const ctx = (sid: string) => {
    (cookies as jest.Mock).mockResolvedValue({ get: () => ({ value: sid }) });
    (headers as jest.Mock).mockResolvedValue(new Headers({ "x-pathname": "/users" }));
  };

  it("页面守卫：空闲过期 → 302 到登录，并记录 session_expired", async () => {
    const s = await create();
    ctx(s.id);
    jest.spyOn(Date, "now").mockReturnValue(T0 + 31 * MIN);
    await expect(requireSession()).rejects.toThrow("NEXT_REDIRECT /auth/login?returnTo=%2Fusers");
    expect(await getSessionStore().get(s.id)).toBeNull();
    expect(auditRecords().some((x) => x.event === "session_expired" && x.reason === "idle")).toBe(true);
  });

  it("页面守卫：有效请求计为活动", async () => {
    const s = await create();
    ctx(s.id);
    jest.spyOn(Date, "now").mockReturnValue(T0 + 10 * MIN);
    await requireSession();
    expect((await getSessionStore().get(s.id))!.lastAccessedAt).toBe(iso(T0 + 10 * MIN));
  });

  const callMe = (sid: string) =>
    apiMe(new NextRequest("http://localhost:3000/api/me", { headers: { cookie: `${SESSION_COOKIE}=${sid}` } }));

  it("/api/me：过期 → 401 session_expired；有效请求重置空闲计时", async () => {
    const a = await create();
    jest.spyOn(Date, "now").mockReturnValue(T0 + 31 * MIN);
    const res = await callMe(a.id);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "session_expired" });

    const b = await create();
    jest.spyOn(Date, "now").mockReturnValue(T0 + 5 * MIN);
    expect((await callMe(b.id)).status).toBe(200);
    expect((await getSessionStore().get(b.id))!.lastAccessedAt).toBe(iso(T0 + 5 * MIN));
  });
});
