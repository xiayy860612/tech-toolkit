import { http, HttpResponse } from "msw";
import type { components } from "@/lib/service-client/types.generated";

export const SERVICE_URL = "http://svc.test";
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

export type ServiceMode = "ok" | "down" | "server_error" | "bad_request";

/**
 * platform-service 桩（contracts/platform-service-api.yaml，R11）：OIDC 协议、令牌与会话都在 service 内，
 * web 只拿到不透明会话 id；业务接口用 `Authorization: Session <id>` 鉴权。
 */
export function createServiceStub() {
  const attempts = new Map<string, { state: string; redirectUri: string }>();
  const codes = new Map<string, string>(); // code -> attempt
  const stub = {
    /** login / session / logout 的故障模式 */
    mode: "ok" as ServiceMode,
    /** /api/v1/me 的故障模式（独立于 mode，便于测"会话在，但 service 暂时不可用"） */
    meMode: "ok" as "ok" | "down" | "server_error",
    sub: "user-1",
    counter: 0,
    loginRequests: [] as Record<string, unknown>[],
    sessionRequests: [] as Record<string, unknown>[],
    logoutRequests: [] as { authorization: string | null; body: Record<string, unknown> }[],
    meRequests: [] as (string | null)[],
    /** service 里当前存活的会话：id -> sub */
    sessions: new Map<string, string>(),

    /** 模拟用户在 IdP 登录成功：返回将回跳的 code */
    authorize(authorizationUrl: string | URL): string {
      const u = new URL(authorizationUrl);
      if (`${u.origin}${u.pathname}` !== IDP_AUTH) throw new Error("非授权端点");
      const code = `code-${++stub.counter}`;
      codes.set(code, u.searchParams.get("attempt")!);
      return code;
    },

    /** 模拟 service 端会话过期/被销毁 */
    expire(sessionId: string) {
      stub.sessions.delete(sessionId);
    },

    handlers: [] as unknown[],
  };

  const gate = () => {
    if (stub.mode === "down") return HttpResponse.error();
    if (stub.mode === "server_error") return problem(502, "Bad Gateway");
    if (stub.mode === "bad_request") return problem(400, "Bad Request");
    return null;
  };
  const sessionIdOf = (header: string | null) => (header?.startsWith("Session ") ? header.slice("Session ".length) : null);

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
    http.post(`${SERVICE_URL}/api/v1/oidc/session`, async ({ request }) => {
      const body = (await request.json()) as { attempt: string; code: string; state: string };
      stub.sessionRequests.push(body);
      const blocked = gate();
      if (blocked) return blocked;
      const a = attempts.get(body.attempt);
      if (!a || a.state !== body.state || codes.get(body.code) !== body.attempt) return problem(400, "Bad Request");
      codes.delete(body.code);
      const sessionId = `sid-${++stub.counter}-opaque`;
      stub.sessions.set(sessionId, stub.sub);
      return HttpResponse.json({ sessionId, sub: stub.sub });
    }),
    http.post(`${SERVICE_URL}/api/v1/oidc/logout`, async ({ request }) => {
      const body = (await request.json()) as { postLogoutRedirectUri?: string };
      const authorization = request.headers.get("authorization");
      stub.logoutRequests.push({ authorization, body });
      const blocked = gate();
      if (blocked) return blocked;
      const id = sessionIdOf(authorization);
      if (!id) return problem(401, "Unauthorized");
      if (body.postLogoutRedirectUri !== POST_LOGOUT_URI) return problem(400, "Bad Request");
      stub.sessions.delete(id); // 会话不存在也返回 200
      const url = new URL(IDP_LOGOUT);
      url.searchParams.set("post_logout_redirect_uri", body.postLogoutRedirectUri);
      return HttpResponse.json({ url: url.href });
    }),
    http.get(`${SERVICE_URL}/api/v1/me`, ({ request }) => {
      const authorization = request.headers.get("authorization");
      stub.meRequests.push(authorization);
      if (stub.meMode === "down") return HttpResponse.error();
      if (stub.meMode === "server_error") return problem(502, "Bad Gateway");
      const id = sessionIdOf(authorization);
      const sub = id ? stub.sessions.get(id) : undefined;
      if (!sub) {
        return HttpResponse.json(
          { type: "about:blank", title: "Unauthorized", status: 401 },
          { status: 401, headers: { "content-type": "application/problem+json", "www-authenticate": "Session" } },
        );
      }
      return HttpResponse.json({ ...ME, sub });
    }),
  ];
  return stub;
}
