/** @jest-environment node */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { OidcServiceError, buildLogoutUrl, exchangeCode, refreshTokens, startLogin } from "@/lib/service-client/oidc";
import { REDIRECT_URI, SERVICE_URL, createOidcStub } from "../support/msw/service";

const svc = createOidcStub();
const server = setupServer();
beforeAll(() => {
  server.use(...(svc.handlers as never[]));
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  svc.mode = "ok";
  svc.refreshTokens.add("rt-known");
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

describe("exchangeCode", () => {
  it("缺少 sub 的响应视为不可用", async () => {
    server.use(http.post(`${SERVICE_URL}/api/v1/oidc/token`, () => HttpResponse.json({ accessToken: "a", expiresIn: 60 })));
    expect(await kindOf(exchangeCode({ attempt: "x", code: "c", state: "s" }))).toBe("unavailable");
  });

  it("映射为 expiresInSeconds", async () => {
    server.use(
      http.post(`${SERVICE_URL}/api/v1/oidc/token`, () =>
        HttpResponse.json({ sub: "u", accessToken: "a", refreshToken: "r", idToken: "i", expiresIn: 60 }),
      ),
    );
    expect(await exchangeCode({ attempt: "x", code: "c", state: "s" })).toEqual({
      sub: "u",
      accessToken: "a",
      refreshToken: "r",
      idToken: "i",
      expiresInSeconds: 60,
    });
  });

  it("service 401 → rejected", async () => {
    server.use(http.post(`${SERVICE_URL}/api/v1/oidc/token`, () => new HttpResponse(null, { status: 401 })));
    expect(await kindOf(exchangeCode({ attempt: "x", code: "c", state: "s" }))).toBe("rejected");
  });
});

describe("refreshTokens", () => {
  it("成功返回新令牌；可省略 refreshToken / idToken", async () => {
    server.use(http.post(`${SERVICE_URL}/api/v1/oidc/refresh`, () => HttpResponse.json({ accessToken: "a2", expiresIn: 30 })));
    expect(await refreshTokens("rt-known")).toEqual({ accessToken: "a2", refreshToken: undefined, idToken: undefined, expiresInSeconds: 30 });
  });

  it("401 → rejected；502/网络错误 → unavailable", async () => {
    svc.mode = "rejected";
    expect(await kindOf(refreshTokens("rt-known"))).toBe("rejected");
    svc.mode = "server_error";
    expect(await kindOf(refreshTokens("rt-known"))).toBe("unavailable");
    svc.mode = "down";
    expect(await kindOf(refreshTokens("rt-known"))).toBe("unavailable");
  });
});

describe("buildLogoutUrl", () => {
  it("带 id_token_hint 与固定回跳", async () => {
    const url = new URL(await buildLogoutUrl("http://localhost:3000/", "idt-1"));
    expect(url.searchParams.get("id_token_hint")).toBe("idt-1");
    expect(url.searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:3000/");
  });

  it("service 拒绝（400）→ bad_request", async () => {
    expect(await kindOf(buildLogoutUrl("https://evil.example/"))).toBe("bad_request");
  });
});
