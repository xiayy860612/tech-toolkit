/** @jest-environment node */
import { setupServer } from "msw/node";
import { NextRequest } from "next/server";
import { GET as login } from "@/app/auth/login/route";
import { GET as callback } from "@/app/auth/callback/route";
import { GET as apiMe } from "@/app/api/me/route";
import { POST as logout } from "@/app/auth/logout/route";
import { LOGIN_ATTEMPT_COOKIE } from "@/lib/oidc/login-attempt";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import { createServiceStub } from "../support/msw/service";

/** SC-007 / FR-021：完整流程产生的所有日志输出都不含密码、令牌、授权码、state、attempt */
const kc = createServiceStub();
const server = setupServer();
const lines: string[] = [];

beforeAll(() => {
  server.use(...(kc.handlers as never[]));
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  lines.length = 0;
  kc.mode = "ok";
  kc.meMode = "ok";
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
  const nonce = loc.searchParams.get("attempt")!;
  const code = kc.authorize(loc);
  const attempt = res.cookies.get(LOGIN_ATTEMPT_COOKIE)!.value;
  const back = await callback(
    new NextRequest(`http://localhost:3000/auth/callback?code=${code}&state=${state}`, {
      headers: { cookie: cookieHeader({ [LOGIN_ATTEMPT_COOKIE]: attempt }) },
    }),
  );
  const sid = back.cookies.get(SESSION_COOKIE)!.value;
  return { sid, state, attemptId: nonce, code, attempt };
}

const me = (sid: string) =>
  apiMe(new NextRequest("http://localhost:3000/api/me", { headers: { cookie: cookieHeader({ [SESSION_COOKIE]: sid }) } }));

describe("日志卫生", () => {
  it("登录、/api/me、会话过期、退出、service 故障，输出里没有任何敏感值", async () => {
    const secrets: string[] = [];
    const remember = (f: { sid: string; state: string; attemptId: string; code: string; attempt: string }) =>
      secrets.push(f.sid, f.state, f.attemptId, f.code, f.attempt);

    // 成功登录 + 取用户
    const a = await fullLogin();
    remember(a);
    expect((await me(a.sid)).status).toBe(200);

    // service 判会话失效（过期 / 续期被拒 / 被销毁）
    const b = await fullLogin();
    remember(b);
    kc.expire(b.sid);
    expect((await me(b.sid)).status).toBe(401);

    // service 暂时不可用：不踢人
    kc.meMode = "down";
    expect((await me(a.sid)).status).toBe(503);
    kc.meMode = "ok";

    // 退出（成功），再退出（service 故障）
    for (const mode of ["ok", "down"] as const) {
      const d = await fullLogin();
      remember(d);
      kc.mode = mode;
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
      kc.mode = "ok";
    }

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
