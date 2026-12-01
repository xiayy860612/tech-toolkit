/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { OidcServiceError, createSession, logoutSession, startLogin } from "@/lib/service-client/oidc";
import { POST_LOGOUT_URI, REDIRECT_URI, SERVICE_URL, createServiceStub } from "../support/msw/service";

const svc = createServiceStub();
const server = setupServer();
beforeAll(() => {
  server.use(...(svc.handlers as never[]));
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  svc.mode = "ok";
});
afterEach(() => server.resetHandlers(...(svc.handlers as never[])));
afterAll(() => server.close());

const kindOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof OidcServiceError ? e.kind : "other";
  }
  return "none";
};

describe("startLogin", () => {
  it("POST /api/v1/oidc/login，不带 Authorization，返回授权 URL 与 attempt", async () => {
    let auth: string | null = "unset";
    server.use(
      http.post(`${SERVICE_URL}/api/v1/oidc/login`, ({ request }) => {
        auth = request.headers.get("authorization");
        return HttpResponse.json({ authorizationUrl: "https://idp.test/auth?x=1", attempt: "a1" });
      }),
    );
    expect(await startLogin(REDIRECT_URI)).toEqual({ authorizationUrl: "https://idp.test/auth?x=1", attempt: "a1" });
    expect(auth).toBeNull();
  });

  it.each([
    ["down", "unavailable"],
    ["server_error", "unavailable"],
    ["bad_request", "bad_request"],
  ] as const)("service %s → %s", async (mode, kind) => {
    svc.mode = mode;
    expect(await kindOf(startLogin(REDIRECT_URI))).toBe(kind);
  });

  it("响应不符合契约 → unavailable", async () => {
    server.use(http.post(`${SERVICE_URL}/api/v1/oidc/login`, () => HttpResponse.json({ nope: true })));
    expect(await kindOf(startLogin(REDIRECT_URI))).toBe("unavailable");
  });

  it("响应不是 JSON → unavailable", async () => {
    server.use(http.post(`${SERVICE_URL}/api/v1/oidc/login`, () => new HttpResponse("<html>", { status: 200 })));
    expect(await kindOf(startLogin(REDIRECT_URI))).toBe("unavailable");
  });
});

describe("createSession", () => {
  it("POST /api/v1/oidc/session，只返回不透明会话 id 与 sub（没有任何令牌）", async () => {
    server.use(
      http.post(`${SERVICE_URL}/api/v1/oidc/session`, () =>
        HttpResponse.json({ sessionId: "sid-1", sub: "u", accessToken: "leak", refreshToken: "leak" }),
      ),
    );
    const r = await createSession({ attempt: "x", code: "c", state: "s" });
    expect(r).toEqual({ sessionId: "sid-1", sub: "u" });
    expect(JSON.stringify(r)).not.toContain("leak");
  });

  it("缺少 sessionId 的响应视为不可用", async () => {
    server.use(http.post(`${SERVICE_URL}/api/v1/oidc/session`, () => HttpResponse.json({ sub: "u" })));
    expect(await kindOf(createSession({ attempt: "x", code: "c", state: "s" }))).toBe("unavailable");
  });

  it("service 401 → rejected；400 → bad_request；502 → unavailable", async () => {
    server.use(http.post(`${SERVICE_URL}/api/v1/oidc/session`, () => new HttpResponse(null, { status: 401 })));
    expect(await kindOf(createSession({ attempt: "x", code: "c", state: "s" }))).toBe("rejected");
    server.resetHandlers(...(svc.handlers as never[]));
    svc.mode = "bad_request";
    expect(await kindOf(createSession({ attempt: "x", code: "c", state: "s" }))).toBe("bad_request");
    svc.mode = "server_error";
    expect(await kindOf(createSession({ attempt: "x", code: "c", state: "s" }))).toBe("unavailable");
  });
});

describe("logoutSession", () => {
  it("带 Authorization: Session <id> 与固定回跳，返回 end_session 地址", async () => {
    svc.sessions.set("sid-9", "user-1");
    svc.logoutRequests.length = 0;
    const url = new URL(await logoutSession("sid-9", POST_LOGOUT_URI));
    expect(url.searchParams.get("post_logout_redirect_uri")).toBe(POST_LOGOUT_URI);
    expect(svc.logoutRequests).toEqual([{ authorization: "Session sid-9", body: { postLogoutRedirectUri: POST_LOGOUT_URI } }]);
    expect(svc.sessions.has("sid-9")).toBe(false);
  });

  it("service 拒绝回跳地址（400）→ bad_request；不可达 → unavailable", async () => {
    expect(await kindOf(logoutSession("sid-9", "https://evil.example/"))).toBe("bad_request");
    svc.mode = "down";
    expect(await kindOf(logoutSession("sid-9", POST_LOGOUT_URI))).toBe("unavailable");
  });
});
