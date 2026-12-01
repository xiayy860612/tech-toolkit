import { http, HttpResponse } from "msw";
import type { components } from "@/lib/service-client/types.generated";

export const SERVICE_URL = "http://svc.test";
export const VALID_TOKEN = "at-valid";
export const REDIRECT_URI = "http://localhost:3000/auth/callback";
export const POST_LOGOUT_URI = "http://localhost:3000/";
export const IDP_AUTH = "https://idp.test/auth";
export const IDP_LOGOUT = "https://idp.test/logout";

export const ME: components["schemas"]["Me"] = {
  sub: "user-1",
  username: "alice",
  displayName: "Alice Admin",
  email: "alice@example.com",
  initial: "A",
};

const problem = (status: number, title: string) =>
  HttpResponse.json({ type: "about:blank", title, status }, { status, headers: { "content-type": "application/problem+json" } });

/** platform-service 桩：响应形状遵循 contracts/platform-service-api.yaml */
export const serviceHandlers = {
  me: http.get(`${SERVICE_URL}/api/v1/me`, ({ request }) =>
    request.headers.get("authorization") === `Bearer ${VALID_TOKEN}`
      ? HttpResponse.json(ME)
      : HttpResponse.json(
          { type: "about:blank", title: "Unauthorized", status: 401 },
          { status: 401, headers: { "content-type": "application/problem+json", "www-authenticate": "Bearer" } },
        ),
  ),
};

export type OidcStubMode = "ok" | "down" | "server_error" | "bad_request" | "rejected";

/**
 * platform-service 的 OIDC 接口桩（/api/v1/oidc/*）。web 不再接触 Keycloak 与 client secret，
 * 所以测试只需模拟 service：state/nonce/PKCE 与 attempt 由"service"生成，换令牌与续期也由它完成。
 */
export function createOidcStub() {
  const attempts = new Map<string, { state: string; redirectUri: string }>();
  const codes = new Map<string, string>(); // code -> attempt
  const stub = {
    mode: "ok" as OidcStubMode,
    sub: "user-1",
    counter: 0,
    loginRequests: [] as Record<string, unknown>[],
    tokenRequests: [] as Record<string, unknown>[],
    refreshRequests: [] as Record<string, unknown>[],
    logoutRequests: [] as Record<string, unknown>[],
    /** 当前"service/IdP"认可的 refresh token（测试可直接登记） */
    refreshTokens: new Set<string>(),

    /** 模拟用户在 IdP 登录成功：返回将回跳的 code */
    authorize(authorizationUrl: string | URL): string {
      const u = new URL(authorizationUrl);
      if (`${u.origin}${u.pathname}` !== IDP_AUTH) throw new Error("非授权端点");
      const attempt = u.searchParams.get("attempt")!;
      const code = `code-${++stub.counter}`;
      codes.set(code, attempt);
      return code;
    },

    handlers: [] as unknown[],
  };

  const gate = () => {
    if (stub.mode === "down") return HttpResponse.error();
    if (stub.mode === "server_error") return problem(502, "Bad Gateway");
    if (stub.mode === "bad_request") return problem(400, "Bad Request");
    return null;
  };

  stub.handlers = [
    http.post(`${SERVICE_URL}/api/v1/oidc/login`, async ({ request }) => {
      const body = (await request.json()) as { redirectUri?: string };
      stub.loginRequests.push(body);
      const blocked = gate();
      if (blocked) return blocked;
      if (body.redirectUri !== REDIRECT_URI) return problem(400, "Bad Request");
      const n = ++stub.counter;
      const attempt = `att-${n}`;
      const state = `state-${n}`;
      attempts.set(attempt, { state, redirectUri: body.redirectUri });
      const url = new URL(IDP_AUTH);
      url.searchParams.set("state", state);
      url.searchParams.set("attempt", attempt);
      return HttpResponse.json({ authorizationUrl: url.href, attempt });
    }),
    http.post(`${SERVICE_URL}/api/v1/oidc/token`, async ({ request }) => {
      const body = (await request.json()) as { attempt: string; code: string; state: string };
      stub.tokenRequests.push(body);
      const blocked = gate();
      if (blocked) return blocked;
      const a = attempts.get(body.attempt);
      if (!a || a.state !== body.state || codes.get(body.code) !== body.attempt) return problem(400, "Bad Request");
      codes.delete(body.code);
      const n = ++stub.counter;
      stub.refreshTokens.add(`rt-${n}`);
      return HttpResponse.json({
        sub: stub.sub,
        accessToken: `at-${n}`,
        refreshToken: `rt-${n}`,
        idToken: `idt-${n}`,
        expiresIn: 300,
      });
    }),
    http.post(`${SERVICE_URL}/api/v1/oidc/refresh`, async ({ request }) => {
      const body = (await request.json()) as { refreshToken: string };
      stub.refreshRequests.push(body);
      if (stub.mode === "rejected") return problem(401, "Unauthorized");
      const blocked = gate();
      if (blocked) return blocked;
      if (!stub.refreshTokens.has(body.refreshToken)) return problem(401, "Unauthorized");
      const n = ++stub.counter;
      stub.refreshTokens.add(`rt-${n}`);
      return HttpResponse.json({ accessToken: `at-${n}`, refreshToken: `rt-${n}`, expiresIn: 300 });
    }),
    http.post(`${SERVICE_URL}/api/v1/oidc/logout-url`, async ({ request }) => {
      const body = (await request.json()) as { postLogoutRedirectUri?: string; idToken?: string };
      stub.logoutRequests.push(body);
      const blocked = gate();
      if (blocked) return blocked;
      if (body.postLogoutRedirectUri !== POST_LOGOUT_URI) return problem(400, "Bad Request");
      const url = new URL(IDP_LOGOUT);
      url.searchParams.set("post_logout_redirect_uri", body.postLogoutRedirectUri);
      if (body.idToken) url.searchParams.set("id_token_hint", body.idToken);
      return HttpResponse.json({ url: url.href });
    }),
  ];
  return stub;
}
