/** @jest-environment node */
import { NextRequest } from "next/server";
import { setupServer } from "msw/node";
import { GET as login } from "@/app/auth/login/route";
import { GET as callback } from "@/app/auth/callback/route";
import { resetOidcConfigCache } from "@/lib/oidc/client";
import { LOGIN_ATTEMPT_COOKIE } from "@/lib/oidc/login-attempt";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";
import { loadConfig } from "@/lib/config";
import { createKeycloakStub } from "../support/msw/keycloak";

let kc: Awaited<ReturnType<typeof createKeycloakStub>>;
const server = setupServer();
let auditSpy: jest.SpyInstance;

beforeAll(async () => {
  kc = await createKeycloakStub();
  server.use(...kc.handlers);
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  kc.mode = "ok";
  kc.nonceOverride = undefined;
  kc.tokenRequests = [];
  resetOidcConfigCache();
  auditSpy = jest.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});
afterAll(() => server.close());

interface Started {
  code: string;
  state: string;
  attemptCookie: string;
}

/** 浏览器发起登录，并在 Keycloak 登录成功，得到回跳所需的 code/state 与 cookie */
async function start(returnTo?: string): Promise<Started> {
  const res = await login(new NextRequest(`http://localhost:3000/auth/login${returnTo ? `?returnTo=${returnTo}` : ""}`));
  const location = res.headers.get("location")!;
  return {
    code: kc.authorize(location),
    state: new URL(location).searchParams.get("state")!,
    attemptCookie: res.cookies.get(LOGIN_ATTEMPT_COOKIE)!.value,
  };
}

const back = (query: Record<string, string>, cookies: Record<string, string>) =>
  callback(
    new NextRequest(`http://localhost:3000/auth/callback?${new URLSearchParams(query)}`, {
      headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") },
    }),
  );

const failure = (res: Response, code: string) =>
  expect(res.headers.get("location")).toBe(`http://localhost:3000/login?error=${code}`);

describe("GET /auth/callback 成功", () => {
  it("新建会话、302 到 returnTo、清除 LoginAttempt cookie", async () => {
    const s = await start("/users");
    const res = await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost:3000/users");

    const sid = res.cookies.get(SESSION_COOKIE)!;
    expect(sid.httpOnly).toBe(true);
    expect(sid.sameSite).toBe("lax");
    expect(sid.secure).toBeFalsy();
    expect(Buffer.from(sid.value, "base64url").length).toBeGreaterThanOrEqual(16);

    const session = (await getSessionStore().get(sid.value))!;
    expect(session.sub).toBe("user-1");
    expect(session.accessToken).toMatch(/^at-/);
    expect(session.refreshToken).toMatch(/^rt-/);
    expect(session.idToken).toBeTruthy();

    const cleared = res.cookies.get(LOGIN_ATTEMPT_COOKIE)!;
    expect(cleared.value).toBe("");
    expect(cleared.maxAge).toBe(0);
    // 令牌不出现在响应头里
    expect(JSON.stringify([...res.headers])).not.toContain(session.accessToken);
  });

  it("缺省 returnTo 为 /", async () => {
    const s = await start();
    const res = await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie });
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("旧会话 cookie 作废，新 id 不同于旧 id（防会话固定）", async () => {
    const old = await getSessionStore().create({
      sub: "u0",
      createdAt: new Date().toISOString(),
      lastAccessedAt: new Date().toISOString(),
      accessToken: "x",
      accessTokenExpiresAt: new Date().toISOString(),
    });
    const s = await start();
    const res = await back(
      { code: s.code, state: s.state },
      { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie, [SESSION_COOKIE]: old.id },
    );
    expect(res.cookies.get(SESSION_COOKIE)!.value).not.toBe(old.id);
    expect(await getSessionStore().get(old.id)).toBeNull();
  });

  it("token 请求带 code_verifier 与 client 认证，并记录 login_success（不含令牌）", async () => {
    const s = await start();
    await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie });
    expect(kc.tokenRequests[0].get("code_verifier")).toBeTruthy();
    const line = auditSpy.mock.calls.map((c) => c[0] as string).find((l) => l.includes("login_success"))!;
    const rec = JSON.parse(line);
    expect(rec).toMatchObject({ event: "login_success", sub: "user-1" });
    expect(line).not.toContain("at-");
    expect(line).not.toContain(s.code);
    expect(line).not.toContain(s.state);
  });
});

describe("GET /auth/callback 失败", () => {
  it("缺少 LoginAttempt cookie → request_expired", async () => {
    const s = await start();
    failure(await back({ code: s.code, state: s.state }, {}), "request_expired");
  });

  it("state 缺失 → request_expired", async () => {
    const s = await start();
    failure(await back({ code: s.code }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie }), "request_expired");
  });

  it("state 不匹配 → request_expired", async () => {
    const s = await start();
    failure(
      await back({ code: s.code, state: "other" }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie }),
      "request_expired",
    );
  });

  it("LoginAttempt 超过 10 分钟 → request_expired", async () => {
    const s = await start();
    const real = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(real + 11 * 60_000);
    const res = await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie });
    failure(res, "request_expired");
    expect(res.cookies.get(LOGIN_ATTEMPT_COOKIE)!.maxAge).toBe(0);
  });

  it("cookie 被篡改 → request_expired", async () => {
    const s = await start();
    failure(
      await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: `${s.attemptCookie}zz` }),
      "request_expired",
    );
  });

  it("access_denied → cancelled", async () => {
    const s = await start();
    failure(
      await back({ error: "access_denied", state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie }),
      "cancelled",
    );
  });

  it("Keycloak 其他 error → failed", async () => {
    const s = await start();
    failure(
      await back({ error: "server_error", state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie }),
      "failed",
    );
  });

  it("缺少 code → failed", async () => {
    const s = await start();
    failure(await back({ state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie }), "failed");
  });

  it("换令牌时 Keycloak 不可达 → idp_unavailable", async () => {
    const s = await start();
    kc.mode = "down";
    failure(await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie }), "idp_unavailable");
  });

  it("Keycloak 5xx → idp_unavailable", async () => {
    const s = await start();
    kc.mode = "server_error";
    failure(await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie }), "idp_unavailable");
  });

  it("code 被拒（invalid_grant）→ failed", async () => {
    const s = await start();
    kc.mode = "invalid_grant";
    failure(await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie }), "failed");
  });

  it("id_token 的 nonce 不符 → failed，且不创建会话", async () => {
    const s = await start();
    kc.nonceOverride = "attacker-nonce";
    const res = await back({ code: s.code, state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie });
    failure(res, "failed");
    expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("失败记录 login_failure 与原因", async () => {
    const s = await start();
    await back({ error: "access_denied", state: s.state }, { [LOGIN_ATTEMPT_COOKIE]: s.attemptCookie });
    const rec = auditSpy.mock.calls.map((c) => JSON.parse(c[0] as string)).find((r) => r.event === "login_failure");
    expect(rec.reason).toBe("cancelled");
  });
});

describe("并发登录（两个标签页）", () => {
  it("后发起者成功；先发起者回跳得 request_expired，可重试", async () => {
    const first = await start("/a");
    const second = await start("/b"); // 浏览器里 LoginAttempt cookie 被第二次覆盖
    const lost = await back({ code: first.code, state: first.state }, { [LOGIN_ATTEMPT_COOKIE]: second.attemptCookie });
    failure(lost, "request_expired");

    const s2 = await start("/b");
    const ok = await back({ code: s2.code, state: s2.state }, { [LOGIN_ATTEMPT_COOKIE]: s2.attemptCookie });
    expect(ok.headers.get("location")).toBe("http://localhost:3000/b");
  });
});

describe("sessionCookieOptions", () => {
  const cfg = (url: string) =>
    loadConfig({ PLATFORM_OIDC_ISSUER_URI: "https://kc.test/r", PLATFORM_OIDC_CLIENT_SECRET: "x", PLATFORM_BASE_URL: url });
  it("HTTPS 部署带 Secure，且 HttpOnly + SameSite=Lax", () => {
    expect(sessionCookieOptions(cfg("https://p.example.com"))).toMatchObject({ httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  });
  it("HTTP（本地开发）不带 Secure", () => {
    expect(sessionCookieOptions(cfg("http://localhost:3000")).secure).toBe(false);
  });
});
