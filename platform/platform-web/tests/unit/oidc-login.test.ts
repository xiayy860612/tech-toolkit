/** @jest-environment node */
import { NextRequest } from "next/server";
import { setupServer } from "msw/node";
import { GET } from "@/app/auth/login/route";
import { loadConfig } from "@/lib/config";
import { LOGIN_ATTEMPT_COOKIE, loginAttemptCookieOptions, openAttempt, sealAttempt } from "@/lib/oidc/login-attempt";
import { IDP_AUTH, REDIRECT_URI, createServiceStub } from "../support/msw/service";

const svc = createServiceStub();
const server = setupServer();
beforeAll(() => {
  server.use(...(svc.handlers as never[]));
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  svc.mode = "ok";
  svc.loginRequests = [];
});
afterAll(() => server.close());

const login = (qs = "") => GET(new NextRequest(`http://localhost:3000/auth/login${qs}`));

describe("GET /auth/login", () => {
  it("向 platform-service 取登录地址并 302（web 只传回跳地址，不生成 state/PKCE）", async () => {
    const res = await login("?returnTo=/users");
    expect(res.status).toBe(302);
    const url = new URL(res.headers.get("location")!);
    expect(`${url.origin}${url.pathname}`).toBe(IDP_AUTH);
    expect(svc.loginRequests).toEqual([{ redirectUri: REDIRECT_URI }]);
  });

  it("写 LoginAttempt cookie：HttpOnly、SameSite=Lax、≤10 分钟，只含 service 的 attempt 与已校验的 returnTo", async () => {
    const res = await login("?returnTo=/users");
    const cookie = res.cookies.get(LOGIN_ATTEMPT_COOKIE)!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("lax");
    expect(cookie.maxAge).toBeLessThanOrEqual(600);
    expect(cookie.secure).toBeFalsy();

    const attempt = openAttempt(cookie.value)!;
    expect(attempt.attempt).toBe(new URL(res.headers.get("location")!).searchParams.get("attempt"));
    expect(attempt.returnTo).toBe("/users");
    expect(Object.keys(attempt).sort()).toEqual(["attempt", "createdAt", "returnTo"]);
  });

  it.each(["?returnTo=//evil.example", "?returnTo=https://x", "?returnTo=/%5Cevil", ""])(
    "非法或缺省 returnTo(%s) 回落 /",
    async (qs) => {
      const attempt = openAttempt((await login(qs)).cookies.get(LOGIN_ATTEMPT_COOKIE)!.value)!;
      expect(attempt.returnTo).toBe("/");
    },
  );

  it("每次发起都向 service 取新的 attempt", async () => {
    const a = openAttempt((await login()).cookies.get(LOGIN_ATTEMPT_COOKIE)!.value)!;
    const b = openAttempt((await login()).cookies.get(LOGIN_ATTEMPT_COOKIE)!.value)!;
    expect(a.attempt).not.toBe(b.attempt);
  });

  it.each([
    ["down", "idp_unavailable"],
    ["server_error", "idp_unavailable"],
    ["bad_request", "failed"],
  ] as const)("service %s → /login?error=%s，且不写 cookie", async (mode, code) => {
    svc.mode = mode;
    const res = await login();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`http://localhost:3000/login?error=${code}`);
    expect(res.cookies.get(LOGIN_ATTEMPT_COOKIE)).toBeUndefined();
  });
});

describe("loginAttemptCookieOptions", () => {
  it("HTTPS 部署带 Secure", () => {
    expect(loginAttemptCookieOptions(loadConfig({ PLATFORM_BASE_URL: "https://p.example.com" })).secure).toBe(true);
  });
});

describe("openAttempt", () => {
  const fresh = () => sealAttempt({ attempt: "a1", returnTo: "/x", createdAt: new Date().toISOString() });

  it("正常往返", () => {
    expect(openAttempt(fresh())).toMatchObject({ attempt: "a1", returnTo: "/x" });
  });

  it("缺失、非法输入、结构不符、过期都返回 null", () => {
    expect(openAttempt(undefined)).toBeNull();
    expect(openAttempt("")).toBeNull();
    expect(openAttempt("abc")).toBeNull();
    expect(openAttempt(Buffer.from('{"attempt":1}').toString("base64url"))).toBeNull();
    expect(openAttempt(Buffer.from("[]").toString("base64url"))).toBeNull();
    expect(openAttempt(fresh(), Date.now() + 11 * 60_000)).toBeNull();
    expect(openAttempt(fresh(), Date.now() + 9 * 60_000)).not.toBeNull();
  });

  it("returnTo 被改成外部地址时，读取时回落 /", () => {
    const forged = sealAttempt({ attempt: "a1", returnTo: "https://evil.example", createdAt: new Date().toISOString() });
    expect(openAttempt(forged)!.returnTo).toBe("/");
  });
});
