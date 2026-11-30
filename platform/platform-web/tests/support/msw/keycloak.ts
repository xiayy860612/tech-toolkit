import { createHash } from "node:crypto";
import { http, HttpResponse } from "msw";
import { SignJWT, exportJWK, generateKeyPair, type JWK } from "jose";

export const ISSUER = "https://kc.test/realms/master";
export const CLIENT_ID = "s2u2m-platform";
export const CLIENT_SECRET = "test-client-secret";
export const REDIRECT_URI = "http://localhost:3000/auth/callback";

type Mode = "ok" | "down" | "server_error" | "invalid_grant";

interface PendingCode {
  nonce: string;
  challenge: string;
}

/**
 * Keycloak 桩：discovery、authorize（由测试调用 `authorize()` 模拟用户登录）、token、jwks、end_session。
 * token 端点会真实校验 client 认证、redirect_uri 与 PKCE(S256)。
 */
export async function createKeycloakStub() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const codes = new Map<string, PendingCode>();
  const refreshTokens = new Set<string>();
  const stub = {
    mode: "ok" as Mode,
    sub: "user-1",
    claims: { name: "Alice Admin", preferred_username: "alice" } as Record<string, unknown>,
    /** 覆盖 id_token 里的 nonce，用来模拟 nonce 不符 */
    nonceOverride: undefined as string | undefined,
    tokenRequests: [] as URLSearchParams[],
    /** 当前 Keycloak 认可的 refresh token（测试可直接登记） */
    refreshTokens,
    counter: 0,

    /** 模拟用户在 Keycloak 登录成功：校验授权请求，返回将回跳的 code */
    authorize(authorizationUrl: string | URL): string {
      const u = new URL(authorizationUrl);
      if (`${u.origin}${u.pathname}` !== `${ISSUER}/protocol/openid-connect/auth`) throw new Error("非授权端点");
      const p = u.searchParams;
      if (p.get("response_type") !== "code" || p.get("client_id") !== CLIENT_ID) throw new Error("授权请求参数错误");
      if (p.get("code_challenge_method") !== "S256") throw new Error("缺少 PKCE S256");
      const code = `code-${++stub.counter}`;
      codes.set(code, { nonce: p.get("nonce")!, challenge: p.get("code_challenge")! });
      return code;
    },

    handlers: [] as ReturnType<typeof http.get>[],
  };

  const idToken = (nonce: string) =>
    new SignJWT({ nonce, ...stub.claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(ISSUER)
      .setAudience(CLIENT_ID)
      .setSubject(stub.sub)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

  const base = `${ISSUER}/protocol/openid-connect`;
  stub.handlers = [
    http.get(`${ISSUER}/.well-known/openid-configuration`, () =>
      stub.mode === "down"
        ? HttpResponse.error()
        : HttpResponse.json({
            issuer: ISSUER,
            authorization_endpoint: `${base}/auth`,
            token_endpoint: `${base}/token`,
            jwks_uri: `${base}/certs`,
            end_session_endpoint: `${base}/logout`,
            response_types_supported: ["code"],
            subject_types_supported: ["public"],
            id_token_signing_alg_values_supported: ["RS256"],
            token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic"],
            code_challenge_methods_supported: ["S256"],
          }),
    ),
    http.get(`${base}/certs`, () => HttpResponse.json({ keys: [jwk] })),
    http.post(`${base}/token`, async ({ request }) => {
      if (stub.mode === "down") return HttpResponse.error();
      if (stub.mode === "server_error") return new HttpResponse("boom", { status: 500 });
      const body = new URLSearchParams(await request.text());
      stub.tokenRequests.push(body);
      const basic = request.headers.get("authorization");
      const secretOk =
        body.get("client_secret") === CLIENT_SECRET ||
        basic === `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`;
      if (!secretOk) return HttpResponse.json({ error: "invalid_client" }, { status: 401 });
      if (stub.mode === "invalid_grant") return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });

      const grant = body.get("grant_type");
      const n = stub.counter++;
      if (grant === "refresh_token") {
        if (!refreshTokens.has(body.get("refresh_token") ?? "")) {
          return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });
        }
        refreshTokens.add(`rt-${n}`);
        return HttpResponse.json({ access_token: `at-${n}`, refresh_token: `rt-${n}`, token_type: "Bearer", expires_in: 300 });
      }
      const pending = codes.get(body.get("code") ?? "");
      codes.delete(body.get("code") ?? "");
      const verifierHash = createHash("sha256")
        .update(body.get("code_verifier") ?? "")
        .digest("base64url");
      if (!pending || body.get("redirect_uri") !== REDIRECT_URI || pending.challenge !== verifierHash) {
        return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });
      }
      refreshTokens.add(`rt-${n}`);
      return HttpResponse.json({
        access_token: `at-${n}`,
        refresh_token: `rt-${n}`,
        id_token: await idToken(stub.nonceOverride ?? pending.nonce),
        token_type: "Bearer",
        expires_in: 300,
      });
    }),
    http.get(`${base}/logout`, () => new HttpResponse(null, { status: 204 })),
  ] as never;
  return stub;
}
