/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { GET as login } from "@/app/auth/login/route";
import { GET as callback } from "@/app/auth/callback/route";
import { GET as apiMe } from "@/app/api/me/route";
import { POST as logout } from "@/app/auth/logout/route";
import { resetOidcConfigCache } from "@/lib/oidc/client";
import { LOGIN_ATTEMPT_COOKIE } from "@/lib/oidc/login-attempt";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { getSessionStore } from "@/lib/session/store";
import { CLIENT_SECRET, createKeycloakStub } from "../support/msw/keycloak";
import { ME, SERVICE_URL } from "../support/msw/service";

/** SC-007 / FR-021：完整流程产生的所有日志输出都不含密码、令牌、授权码、state、nonce、client secret */
let kc: Awaited<ReturnType<typeof createKeycloakStub>>;
let serviceMode: "ok" | "reject" = "ok";
const server = setupServer();
const lines: string[] = [];

beforeAll(async () => {
  kc = await createKeycloakStub();
  server.use(
    ...kc.handlers,
    http.get(`${SERVICE_URL}/api/v1/me`, () =>
      serviceMode === "ok" ? HttpResponse.json(ME) : new HttpResponse(null, { status: 401 }),
    ),
  );
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  lines.length = 0;
  serviceMode = "ok";
  kc.mode = "ok";
  resetOidcConfigCache();
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    jest.spyOn(console, m).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" ")));
  }
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => server.close());

const cookieHeader = (c: Record<string, string>) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join("; ");

async function fullLogin() {
  const res = await login(new NextRequest("http://localhost:3000/auth/login?returnTo=/users"));
  const loc = new URL(res.headers.get("location")!);
  const state = loc.searchParams.get("state")!;
  const nonce = loc.searchParams.get("nonce")!;
  const code = kc.authorize(loc);
  const attempt = res.cookies.get(LOGIN_ATTEMPT_COOKIE)!.value;
  const back = await callback(
    new NextRequest(`http://localhost:3000/auth/callback?code=${code}&state=${state}`, {
      headers: { cookie: cookieHeader({ [LOGIN_ATTEMPT_COOKIE]: attempt }) },
    }),
  );
  const sid = back.cookies.get(SESSION_COOKIE)!.value;
  const session = (await getSessionStore().get(sid))!;
  return { sid, state, nonce, code, session };
}

const me = (sid: string) =>
  apiMe(new NextRequest("http://localhost:3000/api/me", { headers: { cookie: cookieHeader({ [SESSION_COOKIE]: sid }) } }));

describe("日志卫生", () => {
  it("登录、/api/me、续期被拒、service 拒绝、退出，输出里没有任何敏感值", async () => {
    const secrets: string[] = [CLIENT_SECRET];

    // 成功登录 + 取用户
    const a = await fullLogin();
    secrets.push(a.state, a.nonce, a.code, a.session.accessToken, a.session.refreshToken!, a.session.idToken!);
    expect((await me(a.sid)).status).toBe(200);

    // service 拒绝令牌
    serviceMode = "reject";
    const b = await fullLogin();
    secrets.push(b.state, b.nonce, b.code, b.session.accessToken, b.session.refreshToken!, b.session.idToken!);
    expect((await me(b.sid)).status).toBe(401);
    serviceMode = "ok";

    // 续期被拒：令牌即将过期且 Keycloak 返回 invalid_grant
    const c = await fullLogin();
    secrets.push(c.session.accessToken, c.session.refreshToken!, c.session.idToken!);
    await getSessionStore().update(c.sid, { accessTokenExpiresAt: new Date(Date.now() + 1_000).toISOString() });
    kc.mode = "invalid_grant";
    expect((await me(c.sid)).status).toBe(401);
    kc.mode = "ok";

    // 退出
    const d = await fullLogin();
    secrets.push(d.session.accessToken, d.session.refreshToken!, d.session.idToken!);
    const out = await logout(
      new NextRequest("http://localhost:3000/auth/logout", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "sec-fetch-site": "same-origin",
          "x-requested-with": "platform-web",
          cookie: cookieHeader({ [SESSION_COOKIE]: d.sid }),
        },
      }),
    );
    expect(out.status).toBe(200);

    // 确实有审计输出（否则断言没有意义）
    const output = lines.join("\n");
    for (const ev of ["login_success", "session_expired", "logout"]) expect(output).toContain(ev);

    for (const s of secrets) expect(output).not.toContain(s);
    expect(output).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./); // JWT 形态
    expect(output.toLowerCase()).not.toContain("password");
    // 每条审计只含白名单字段
    for (const line of lines) {
      const rec = JSON.parse(line);
      expect(Object.keys(rec).every((k) => ["event", "sub", "reason", "ts", "requestId"].includes(k))).toBe(true);
    }
  });
});
