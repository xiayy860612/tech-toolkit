/** @jest-environment node */
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { setupServer } from "msw/node";
import { GET } from "@/app/auth/login/route";
import { getConfig, loadConfig } from "@/lib/config";
import { LOGIN_ATTEMPT_COOKIE, loginAttemptCookieOptions, openAttempt } from "@/lib/oidc/login-attempt";
import { resetOidcConfigCache } from "@/lib/oidc/client";
import { ISSUER, REDIRECT_URI, createKeycloakStub } from "../support/msw/keycloak";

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
});
afterAll(() => server.close());

const login = (qs = "") => GET(new NextRequest(`http://localhost:3000/auth/login${qs}`));

describe("GET /auth/login", () => {
  it("302 到 Keycloak 授权端点，带 state、nonce、PKCE S256", async () => {
    const res = await login("?returnTo=/users");
    expect(res.status).toBe(302);
    const url = new URL(res.headers.get("location")!);
    expect(`${url.origin}${url.pathname}`).toBe(`${ISSUER}/protocol/openid-connect/auth`);
    const p = url.searchParams;
    expect(p.get("response_type")).toBe("code");
    expect(p.get("client_id")).toBe("s2u2m-platform");
    expect(p.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(p.get("scope")).toContain("openid");
    expect(p.get("code_challenge_method")).toBe("S256");
    expect(p.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(p.get("state")!.length).toBeGreaterThanOrEqual(16);
    expect(p.get("nonce")!.length).toBeGreaterThanOrEqual(16);
    expect(url.searchParams.has("code_verifier")).toBe(false);
  });

  it("写 LoginAttempt cookie：HttpOnly、SameSite=Lax、≤10 分钟，内容与授权请求一致且校验过 returnTo", async () => {
    const res = await login("?returnTo=/users");
    const cookie = res.cookies.get(LOGIN_ATTEMPT_COOKIE)!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("lax");
    expect(cookie.maxAge).toBeLessThanOrEqual(600);
    expect(cookie.secure).toBeFalsy();

    const p = new URL(res.headers.get("location")!).searchParams;
    const attempt = openAttempt(cookie.value, getConfig().oidc.clientSecret)!;
    expect(attempt.state).toBe(p.get("state"));
    expect(attempt.nonce).toBe(p.get("nonce"));
    expect(attempt.returnTo).toBe("/users");
    expect(createHash("sha256").update(attempt.codeVerifier).digest("base64url")).toBe(p.get("code_challenge"));
    // codeVerifier 不以明文出现在 cookie 里
    expect(cookie.value).not.toContain(attempt.codeVerifier);
  });

  it.each(["?returnTo=//evil.example", "?returnTo=https://x", "?returnTo=/%5Cevil", ""])(
    "非法或缺省 returnTo(%s) 回落 /",
    async (qs) => {
      const attempt = openAttempt(
        (await login(qs)).cookies.get(LOGIN_ATTEMPT_COOKIE)!.value,
        getConfig().oidc.clientSecret,
      )!;
      expect(attempt.returnTo).toBe("/");
    },
  );

  it("每次发起的 state/nonce 都不同", async () => {
    const a = new URL((await login()).headers.get("location")!).searchParams;
    const b = new URL((await login()).headers.get("location")!).searchParams;
    expect(a.get("state")).not.toBe(b.get("state"));
    expect(a.get("nonce")).not.toBe(b.get("nonce"));
  });

  it("Keycloak 不可达 → /login?error=idp_unavailable，且不写 cookie", async () => {
    kc.mode = "down";
    const res = await login();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=idp_unavailable");
    expect(res.cookies.get(LOGIN_ATTEMPT_COOKIE)).toBeUndefined();
  });
});

describe("loginAttemptCookieOptions", () => {
  it("HTTPS 部署带 Secure", () => {
    const cfg = loadConfig({
      PLATFORM_OIDC_ISSUER_URI: ISSUER,
      PLATFORM_OIDC_CLIENT_SECRET: "x",
      PLATFORM_BASE_URL: "https://p.example.com",
    });
    expect(loginAttemptCookieOptions(cfg).secure).toBe(true);
  });
});

describe("openAttempt", () => {
  it("篡改、错误密钥、非法输入、过期都返回 null", async () => {
    const secret = getConfig().oidc.clientSecret;
    const value = (await login()).cookies.get(LOGIN_ATTEMPT_COOKIE)!.value;
    expect(openAttempt(value, secret)).not.toBeNull();
    expect(openAttempt(value.slice(0, -2) + "xx", secret)).toBeNull();
    expect(openAttempt(value, "other-secret")).toBeNull();
    expect(openAttempt(undefined, secret)).toBeNull();
    expect(openAttempt("", secret)).toBeNull();
    expect(openAttempt("abc", secret)).toBeNull();
    expect(openAttempt(value, secret, Date.now() + 11 * 60_000)).toBeNull();
    expect(openAttempt(value, secret, Date.now() + 9 * 60_000)).not.toBeNull();
  });
});
