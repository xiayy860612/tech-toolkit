/** @jest-environment node */
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { GET as login } from "@/app/auth/login/route";
import { GET as callback } from "@/app/auth/callback/route";
import { POST as logout } from "@/app/auth/logout/route";
import { LOGIN_ATTEMPT_COOKIE } from "@/lib/oidc/attempts";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";
import { ISSUER, createTenantManagerStub } from "../support/msw/tenant-manager";
import { cookieHeader, loginSession, sessionCookie } from "../support/login";

const BASE = "http://localhost:3000";

describe("auth routes", () => {
  let tm: Awaited<ReturnType<typeof createTenantManagerStub>>;
  const server = setupServer();
  beforeAll(async () => {
    tm = await createTenantManagerStub();
    server.use(...(tm.handlers as never[]));
    server.listen({ onUnhandledRequest: "error" });
    jest.spyOn(console, "info").mockImplementation(() => {});
  });
  beforeEach(() => {
    tm.tokenMode = "ok";
    tm.idToken = {};
    tm.revokeRequests.length = 0;
  });
  afterAll(() => server.close());

  async function begin(returnTo?: string) {
    const url = `${BASE}/auth/login${returnTo === undefined ? "" : `?returnTo=${encodeURIComponent(returnTo)}`}`;
    const res = await login(new NextRequest(url));
    const loc = new URL(res.headers.get("location")!);
    return { res, loc, attempt: res.cookies.get(LOGIN_ATTEMPT_COOKIE)!.value };
  }
  const back = (qs: string, attempt?: string) =>
    callback(new NextRequest(`${BASE}/auth/callback?${qs}`, { headers: attempt ? { cookie: cookieHeader({ [LOGIN_ATTEMPT_COOKIE]: attempt }) } : {} }));
  const dest = (res: Response) => new URL(res.headers.get("location")!);

  describe("GET /auth/login", () => {
    it("302 到 issuer 授权端点（PKCE S256、state、nonce）；attempt cookie 为 HttpOnly + SameSite=Lax，且不含任何授权参数", async () => {
      const { res, loc, attempt } = await begin("/users");
      expect(res.status).toBe(302);
      expect(`${loc.origin}${loc.pathname}`).toBe(`${ISSUER}/oauth2/authorize`);
      expect(loc.searchParams.get("code_challenge_method")).toBe("S256");
      const setCookie = res.headers.get("set-cookie")!;
      expect(setCookie).toMatch(/HttpOnly/i);
      expect(setCookie).toMatch(/SameSite=lax/i);
      expect(setCookie).not.toMatch(/Secure/i); // http 部署
      for (const k of ["state", "nonce", "code_challenge"]) expect(attempt).not.toContain(loc.searchParams.get(k)!);
    });
  });

  describe("GET /auth/callback", () => {
    it("成功：校验 state、换令牌、验 id_token，建立会话；会话 cookie 只含不透明 id，令牌不出现在响应里", async () => {
      const { loc, attempt } = await begin("/tenants?page=2");
      const res = await back(`code=${tm.authorize(loc)}&state=${loc.searchParams.get("state")}`, attempt);
      expect(res.status).toBe(302);
      expect(dest(res).pathname + dest(res).search).toBe("/tenants?page=2");
      const sid = res.cookies.get(SESSION_COOKIE)!.value;
      expect(sid).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const set = res.headers.getSetCookie().join("\n");
      expect(set).toMatch(/pa_sid=[^;]+; Path=\/; HttpOnly; SameSite=lax/i);
      expect(set).not.toMatch(/at-\d|rt-\d|eyJ/);
      expect(JSON.stringify([...res.headers])).not.toMatch(/at-\d|rt-\d|eyJ/);
      expect(getSessionStore().get(sid)).toMatchObject({ sub: "u-admin" });
      expect(res.cookies.get(LOGIN_ATTEMPT_COOKIE)!.value).toBe(""); // attempt 被清除
    });

    it("非法 returnTo（开放重定向）回落到 /", async () => {
      const { loc, attempt } = await begin("//evil.test/x");
      const res = await back(`code=${tm.authorize(loc)}&state=${loc.searchParams.get("state")}`, attempt);
      expect(dest(res).pathname).toBe("/");
      expect(dest(res).origin).toBe(BASE);
    });

    it.each([
      ["没有 attempt cookie", "code=c&state=s", false, "request_expired"],
      ["state 缺失", "code=c", true, "request_expired"],
      ["用户取消", "error=access_denied&state=X", true, "cancelled"],
      ["其他授权错误", "error=server_error&state=X", true, "failed"],
      ["缺少 code", "state=X", true, "failed"],
    ])("%s → /login?error=%s", async (_n, qs, withAttempt, code) => {
      const { loc, attempt } = await begin();
      const state = loc.searchParams.get("state")!;
      const res = await back(qs.replace("X", state), withAttempt ? attempt : undefined);
      expect(dest(res).pathname + dest(res).search).toBe(`/login?error=${code}`);
      expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
    });

    it("state 不符 / attempt 重放 → request_expired", async () => {
      const { loc, attempt } = await begin();
      const code = tm.authorize(loc);
      const bad = await back(`code=${code}&state=forged`, attempt);
      expect(dest(bad).search).toBe("?error=request_expired");
      // attempt 一次性：被消费后再用同一个 cookie 也失败
      const again = await back(`code=${code}&state=${loc.searchParams.get("state")}`, attempt);
      expect(dest(again).search).toBe("?error=request_expired");
    });

    it("令牌端点拒绝 / 不可达 / id_token 校验失败", async () => {
      let a = await begin();
      tm.tokenMode = "invalid_grant";
      expect(dest(await back(`code=zzz&state=${a.loc.searchParams.get("state")}`, a.attempt)).search).toBe("?error=failed");
      a = await begin();
      tm.tokenMode = "down";
      expect(dest(await back(`code=zzz&state=${a.loc.searchParams.get("state")}`, a.attempt)).search).toBe("?error=idp_unavailable");
      tm.tokenMode = "ok";
      tm.idToken = { nonce: "forged" };
      a = await begin();
      const res = await back(`code=${tm.authorize(a.loc)}&state=${a.loc.searchParams.get("state")}`, a.attempt);
      expect(dest(res).search).toBe("?error=failed");
      expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
    });
  });

  describe("POST /auth/logout", () => {
    const post = (headers: Record<string, string>) => logout(new NextRequest(`${BASE}/auth/logout`, { method: "POST", headers }));
    const ok = { origin: BASE, "sec-fetch-site": "same-origin", "x-requested-with": "platform-admin" };

    it("缺少自定义头或非同源 → 403 csrf_failed，会话不受影响", async () => {
      const sid = await loginSession(tm);
      const a = await post({ ...ok, "x-requested-with": "", cookie: sessionCookie(sid) });
      expect(a.status).toBe(403);
      expect(await a.json()).toMatchObject({ code: "csrf_failed" });
      const b = await post({ ...ok, origin: "http://evil.test", cookie: sessionCookie(sid) });
      expect(b.status).toBe(403);
      expect(getSessionStore().get(sid)).toBeDefined();
    });

    it("成功：销毁会话、撤销 refresh token、返回带 id_token_hint 的退出地址并清 cookie", async () => {
      const sid = await loginSession(tm);
      const rt = getSessionStore().get(sid)!.refreshToken!;
      const res = await post({ ...ok, cookie: sessionCookie(sid) });
      expect(res.status).toBe(200);
      const { redirectUrl } = (await res.json()) as { redirectUrl: string };
      const u = new URL(redirectUrl);
      expect(`${u.origin}${u.pathname}`).toBe(`${ISSUER}/connect/logout`);
      expect(u.searchParams.get("id_token_hint")).toBeTruthy();
      expect(u.searchParams.get("post_logout_redirect_uri")).toBe(`${BASE}/`);
      expect(tm.revokeRequests).toEqual([{ token: rt, hint: "refresh_token" }]);
      expect(getSessionStore().get(sid)).toBeUndefined();
      expect(res.cookies.get(SESSION_COOKIE)).toMatchObject({ value: "", maxAge: 0 });
    });

    it("无会话 / 会话已失效：幂等返回 /login", async () => {
      for (const headers of [{ ...ok }, { ...ok, cookie: sessionCookie("gone") }]) {
        const res = await post(headers);
        expect(await res.json()).toEqual({ redirectUrl: "/login" });
      }
    });
  });
});
