import { createHash } from "node:crypto";
import { http, HttpResponse } from "msw";
import { SignJWT, exportJWK, generateKeyPair, type JWK } from "jose";
import type { components } from "@/lib/service-client/types.generated";

export const TM_URL = "http://tm.test";
/** 浏览器可见的 issuer（与内网地址刻意不同，覆盖「授权/退出走 issuer，令牌/JWKS/API 走内网」） */
export const ISSUER = "http://issuer.test";
export const CLIENT_ID = "platform-admin";
export const CLIENT_SECRET = "test-client-secret";
export const REDIRECT_URI = "http://localhost:3000/auth/callback";
export const POST_LOGOUT_URI = "http://localhost:3000/";

type Permission = components["schemas"]["Permission"];
type User = components["schemas"]["User"];

export const ALL_PERMISSIONS: Permission[] = [
  "USER_READ",
  "USER_WRITE",
  "ROLE_ASSIGN",
  "TENANT_READ",
  "TENANT_WRITE",
  "MEMBER_WRITE",
];

const problem = (status: number, title: string, detail?: string) =>
  HttpResponse.json({ type: "about:blank", title, status, detail }, { status, headers: { "content-type": "application/problem+json" } });

const sha256b64url = (v: string) => createHash("sha256").update(v).digest("base64url");

export type TokenMode = "ok" | "down" | "invalid_grant" | "server_error";

export interface ApiCall {
  method: string;
  path: string;
  search: string;
  authorization: string | null;
  contentType: string | null;
  body: string;
}

/**
 * tenant-manager 桩：OIDC 端点（jwks、token、revoke）+ 少量 /api/v1 接口，按契约返回。
 * 令牌是不透明字符串（BFF 不解析 access token）；id_token 用测试 RSA 密钥签名。
 */
export async function createTenantManagerStub() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };

  const codes = new Map<string, { challenge: string; nonce: string; redirectUri: string; sub: string }>();
  const refreshTokens = new Map<string, string>(); // refresh token -> sub
  const accessTokens = new Map<string, string>(); // access token -> sub

  const stub = {
    tokenMode: "ok" as TokenMode,
    /** access token 有效期（秒） */
    ttl: 300,
    counter: 0,
    loginSub: "u-admin",
    /** 当前登录用户拥有的权限（/me 返回） */
    permissions: [...ALL_PERMISSIONS] as Permission[],
    /** 覆盖 id_token 的 claim，用于校验失败场景 */
    idToken: {} as { nonce?: string; aud?: string; iss?: string },
    tokenRequests: [] as { authorization: string | null; form: URLSearchParams }[],
    revokeRequests: [] as { token: string | null; hint: string | null }[],
    apiCalls: [] as ApiCall[],
    users: [] as User[],
    failNext: null as null | { status: number; detail?: string },
    nextApiNetworkError: false,

    /** 模拟用户在登录页完成认证：校验授权请求参数，返回将回跳的 code */
    authorize(authorizationUrl: string | URL): string {
      const u = new URL(authorizationUrl);
      if (`${u.origin}${u.pathname}` !== `${ISSUER}/oauth2/authorize`) throw new Error("非授权端点");
      const p = u.searchParams;
      const expect = { response_type: "code", client_id: CLIENT_ID, scope: "openid", code_challenge_method: "S256", redirect_uri: REDIRECT_URI };
      for (const [k, v] of Object.entries(expect)) if (p.get(k) !== v) throw new Error(`授权参数 ${k} 不符：${p.get(k)}`);
      for (const k of ["state", "nonce", "code_challenge"]) if (!p.get(k)) throw new Error(`缺少授权参数 ${k}`);
      const code = `code-${++stub.counter}`;
      codes.set(code, { challenge: p.get("code_challenge")!, nonce: p.get("nonce")!, redirectUri: p.get("redirect_uri")!, sub: stub.loginSub });
      return code;
    },

    /** 让已签发的 access token 全部失效（模拟用户被停用，API 回 401） */
    invalidateAccessTokens() {
      accessTokens.clear();
    },
    /** 让 refresh token 全部失效（模拟授权被撤销） */
    invalidateRefreshTokens() {
      refreshTokens.clear();
    },
    liveRefreshTokens: () => [...refreshTokens.keys()],

    handlers: [] as unknown[],
  };

  async function issue(sub: string, nonce: string | null) {
    const n = ++stub.counter;
    const access = `at-${n}`;
    const refresh = `rt-${n}`;
    accessTokens.set(access, sub);
    refreshTokens.set(refresh, sub);
    const body: Record<string, unknown> = { access_token: access, refresh_token: refresh, token_type: "Bearer", expires_in: stub.ttl };
    if (nonce !== null) {
      body.id_token = await new SignJWT({ nonce: stub.idToken.nonce ?? nonce })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setIssuer(stub.idToken.iss ?? ISSUER)
        .setAudience(stub.idToken.aud ?? CLIENT_ID)
        .setSubject(sub)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
    }
    return body;
  }

  const expectedBasic = `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`;

  const api = (method: "get" | "post" | "put" | "delete" | "patch", path: string, fn: (ctx: { sub: string; params: Record<string, string | readonly string[] | undefined>; body: string; url: URL }) => Response | Promise<Response>) =>
    http[method](`${TM_URL}/api/v1${path}`, async ({ request, params }) => {
      const url = new URL(request.url);
      const body = await request.text();
      stub.apiCalls.push({
        method: request.method,
        path: url.pathname.replace("/api/v1", ""),
        search: url.search,
        authorization: request.headers.get("authorization"),
        contentType: request.headers.get("content-type"),
        body,
      });
      if (stub.nextApiNetworkError) {
        stub.nextApiNetworkError = false;
        return HttpResponse.error();
      }
      const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
      const sub = token ? accessTokens.get(token) : undefined;
      if (!sub) {
        return new HttpResponse(JSON.stringify({ type: "about:blank", title: "Unauthorized", status: 401 }), {
          status: 401,
          headers: { "content-type": "application/problem+json", "www-authenticate": "Bearer" },
        });
      }
      if (stub.failNext) {
        const f = stub.failNext;
        stub.failNext = null;
        return problem(f.status, "error", f.detail);
      }
      return fn({ sub, params, body, url });
    });

  stub.handlers = [
    http.get(`${TM_URL}/oauth2/jwks`, () => HttpResponse.json({ keys: [jwk] })),
    http.post(`${TM_URL}/oauth2/token`, async ({ request }) => {
      const form = new URLSearchParams(await request.text());
      stub.tokenRequests.push({ authorization: request.headers.get("authorization"), form });
      if (stub.tokenMode === "down") return HttpResponse.error();
      if (stub.tokenMode === "server_error") return new HttpResponse("boom", { status: 500 });
      if (stub.tokenMode === "invalid_grant") return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });
      if (request.headers.get("authorization") !== expectedBasic) return HttpResponse.json({ error: "invalid_client" }, { status: 401 });
      const grant = form.get("grant_type");
      if (grant === "authorization_code") {
        const rec = codes.get(form.get("code") ?? "");
        codes.delete(form.get("code") ?? "");
        if (!rec || rec.redirectUri !== form.get("redirect_uri") || sha256b64url(form.get("code_verifier") ?? "") !== rec.challenge) {
          return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });
        }
        return HttpResponse.json(await issue(rec.sub, rec.nonce));
      }
      if (grant === "refresh_token") {
        const rt = form.get("refresh_token") ?? "";
        const sub = refreshTokens.get(rt);
        refreshTokens.delete(rt); // 轮换：旧 refresh token 用后即失效
        if (!sub) return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });
        return HttpResponse.json(await issue(sub, null));
      }
      return HttpResponse.json({ error: "unsupported_grant_type" }, { status: 400 });
    }),
    http.post(`${TM_URL}/oauth2/revoke`, async ({ request }) => {
      const form = new URLSearchParams(await request.text());
      stub.revokeRequests.push({ token: form.get("token"), hint: form.get("token_type_hint") });
      return new HttpResponse(null, { status: 200 });
    }),

    api("get", "/me", ({ sub }) =>
      HttpResponse.json({ id: sub, username: "admin", displayName: "Admin", platformRoles: ["PLATFORM_ADMIN"], permissions: stub.permissions }),
    ),
    api("get", "/users", ({ url }) => {
      const q = url.searchParams.get("q")?.toLowerCase();
      const items = stub.users.filter((u) => !q || u.username.includes(q));
      return HttpResponse.json({ items, page: Number(url.searchParams.get("page") ?? 0), size: Number(url.searchParams.get("size") ?? 20), total: items.length });
    }),
    api("post", "/users", ({ body }) => {
      const input = JSON.parse(body) as { username: string; email: string; displayName: string };
      if (stub.users.some((u) => u.username === input.username)) return problem(409, "Conflict", "用户名已被使用");
      const user: User = { id: `id-${stub.users.length + 1}`, username: input.username, email: input.email, displayName: input.displayName, status: "ACTIVE", platformRoles: [], createdAt: "2026-01-01T00:00:00Z" };
      stub.users.push(user);
      return HttpResponse.json(user, { status: 201 });
    }),
    api("get", "/users/:userId", ({ params }) => {
      const u = stub.users.find((x) => x.id === params.userId);
      return u ? HttpResponse.json(u) : problem(404, "Not Found", "用户不存在");
    }),
    api("delete", "/tenants/:tenantId/members/:userId", () => new HttpResponse(null, { status: 204 })),
  ];

  return stub;
}
