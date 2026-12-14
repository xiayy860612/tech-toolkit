/** @jest-environment node */
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { GET as login } from "@/app/auth/login/route";
import { GET as callback } from "@/app/auth/callback/route";
import { POST as logout } from "@/app/auth/logout/route";
import { GET as proxyGet, POST as proxyPost } from "@/app/api/[...path]/route";
import { LOGIN_ATTEMPT_COOKIE } from "@/lib/oidc/attempts";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";
import { CLIENT_SECRET, createTenantManagerStub } from "../support/msw/tenant-manager";
import { cookieHeader, sessionCookie } from "../support/login";

/** 日志卫生：完整登录/调用/退出/故障流程产生的所有控制台输出都不含令牌、授权码、state、nonce、会话 id、密码、client secret */
describe("日志卫生", () => {
  let tm: Awaited<ReturnType<typeof createTenantManagerStub>>;
  const server = setupServer();
  const lines: string[] = [];

  beforeAll(async () => {
    tm = await createTenantManagerStub();
    server.use(...(tm.handlers as never[]));
    server.listen({ onUnhandledRequest: "error" });
  });
  beforeEach(() => {
    lines.length = 0;
    tm.tokenMode = "ok";
    for (const m of ["log", "info", "warn", "error", "debug"] as const) {
      jest.spyOn(console, m).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" ")));
    }
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => server.close());

  const BASE = "http://localhost:3000";
  const csrf = { origin: BASE, "sec-fetch-site": "same-origin", "x-requested-with": "platform-admin" };

  async function fullLogin(secrets: string[]) {
    const res = await login(new NextRequest(`${BASE}/auth/login?returnTo=/users`));
    const loc = new URL(res.headers.get("location")!);
    const attempt = res.cookies.get(LOGIN_ATTEMPT_COOKIE)!.value;
    const state = loc.searchParams.get("state")!;
    const code = tm.authorize(loc);
    const back = await callback(
      new NextRequest(`${BASE}/auth/callback?code=${code}&state=${state}`, { headers: { cookie: cookieHeader({ [LOGIN_ATTEMPT_COOKIE]: attempt }) } }),
    );
    const sid = back.cookies.get(SESSION_COOKIE)!.value;
    const s = getSessionStore().get(sid)!;
    secrets.push(sid, attempt, state, loc.searchParams.get("nonce")!, loc.searchParams.get("code_challenge")!, code, s.accessToken, s.refreshToken!, s.idToken);
    return sid;
  }

  it("成功与失败路径的输出里没有任何敏感值，且每条审计只含白名单字段", async () => {
    const secrets: string[] = [CLIENT_SECRET, "long-enough-pass-1"];

    const a = await fullLogin(secrets);
    const g = (path: string, sid: string) => new NextRequest(`${BASE}/api/${path}`, { headers: { cookie: sessionCookie(sid) } });
    expect((await proxyGet(g("me", a), { params: Promise.resolve({ path: ["me"] }) })).status).toBe(200);
    const body = JSON.stringify({ username: "zed", email: "z@x.io", displayName: "Zed", password: "long-enough-pass-1" });
    const post = new NextRequest(`${BASE}/api/users`, { method: "POST", headers: { ...csrf, cookie: sessionCookie(a) }, body });
    expect((await proxyPost(post, { params: Promise.resolve({ path: ["users"] }) })).status).toBe(201);

    // 会话失效
    const b = await fullLogin(secrets);
    getSessionStore().destroy(b);
    expect((await proxyGet(g("me", b), { params: Promise.resolve({ path: ["me"] }) })).status).toBe(401);

    // 登录失败：授权码被拒
    const bad = await login(new NextRequest(`${BASE}/auth/login`));
    tm.tokenMode = "invalid_grant";
    await callback(
      new NextRequest(`${BASE}/auth/callback?code=zzz&state=${new URL(bad.headers.get("location")!).searchParams.get("state")}`, {
        headers: { cookie: cookieHeader({ [LOGIN_ATTEMPT_COOKIE]: bad.cookies.get(LOGIN_ATTEMPT_COOKIE)!.value }) },
      }),
    );
    tm.tokenMode = "ok";

    // 退出
    const c = await fullLogin(secrets);
    const out = await logout(new NextRequest(`${BASE}/auth/logout`, { method: "POST", headers: { ...csrf, cookie: sessionCookie(c) } }));
    expect(out.status).toBe(200);

    const output = lines.join("\n");
    for (const ev of ["login_success", "login_failure", "session_expired", "logout"]) expect(output).toContain(ev);
    for (const s of secrets) expect(output).not.toContain(s);
    expect(output).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./); // JWT 形态
    expect(output.toLowerCase()).not.toContain("password");
    for (const line of lines) {
      const rec = JSON.parse(line);
      expect(Object.keys(rec).every((k) => ["event", "sub", "reason", "ts", "requestId"].includes(k))).toBe(true);
    }
  });
});
