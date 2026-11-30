// 仅用于测试的假 IdP（不得在生产路径引用）。模拟 Keycloak 的 OIDC 端点：
// discovery、jwks、authorize（自动同意）、token（校验 client 认证与 PKCE S256）、end_session。
// 环境变量：FAKE_IDP_PORT(4010)、FAKE_IDP_CLIENT_SECRET、FAKE_IDP_CLIENT_ID、FAKE_IDP_POST_LOGOUT_URI。
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

const PORT = Number(process.env.FAKE_IDP_PORT ?? 4010);
const CLIENT_ID = process.env.FAKE_IDP_CLIENT_ID ?? "s2u2m-platform";
const CLIENT_SECRET = process.env.FAKE_IDP_CLIENT_SECRET ?? "e2e-client-secret";
const POST_LOGOUT = process.env.FAKE_IDP_POST_LOGOUT_URI ?? "http://localhost:3100/";
const ISSUER = `http://localhost:${PORT}/realms/master`;
const OIDC = `${ISSUER}/protocol/openid-connect`;
const USER = { sub: "e2e-user-1", preferred_username: "alice", name: "Alice Admin", email: "alice@example.com" };

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "e2e", alg: "RS256", use: "sig" };
const codes = new Map();
const refreshTokens = new Set();

const sign = (claims, aud, ttl) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "e2e" })
    .setIssuer(ISSUER)
    .setSubject(USER.sub)
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime(ttl)
    .sign(privateKey);

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};
const readForm = async (req) => {
  let data = "";
  for await (const c of req) data += c;
  return new URLSearchParams(data);
};

async function issue(nonce) {
  const refresh = `rt-${randomUUID()}`;
  refreshTokens.add(refresh);
  return {
    access_token: await sign({ azp: CLIENT_ID, ...USER }, "account", "5m"),
    id_token: await sign({ ...(nonce ? { nonce } : {}), ...USER }, CLIENT_ID, "5m"),
    refresh_token: refresh,
    token_type: "Bearer",
    expires_in: 300,
  };
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;
  if (path === "/health") return json(res, 200, { status: "UP" });
  if (path === `/realms/master/.well-known/openid-configuration`) {
    return json(res, 200, {
      issuer: ISSUER,
      authorization_endpoint: `${OIDC}/auth`,
      token_endpoint: `${OIDC}/token`,
      jwks_uri: `${OIDC}/certs`,
      end_session_endpoint: `${OIDC}/logout`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic"],
      code_challenge_methods_supported: ["S256"],
    });
  }
  if (path === `/realms/master/protocol/openid-connect/certs`) return json(res, 200, { keys: [jwk] });

  if (path === `/realms/master/protocol/openid-connect/auth`) {
    const p = url.searchParams;
    if (p.get("client_id") !== CLIENT_ID || p.get("response_type") !== "code" || p.get("code_challenge_method") !== "S256") {
      return json(res, 400, { error: "invalid_request" });
    }
    const code = randomUUID();
    codes.set(code, { nonce: p.get("nonce"), challenge: p.get("code_challenge"), redirectUri: p.get("redirect_uri") });
    const back = new URL(p.get("redirect_uri"));
    back.searchParams.set("code", code);
    back.searchParams.set("state", p.get("state"));
    res.writeHead(302, { location: back.href });
    return res.end();
  }

  if (path === `/realms/master/protocol/openid-connect/token` && req.method === "POST") {
    const body = await readForm(req);
    const basic = req.headers.authorization;
    const secretOk =
      body.get("client_secret") === CLIENT_SECRET ||
      basic === `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`;
    if (!secretOk) return json(res, 401, { error: "invalid_client" });
    if (body.get("grant_type") === "refresh_token") {
      if (!refreshTokens.delete(body.get("refresh_token"))) return json(res, 400, { error: "invalid_grant" });
      return json(res, 200, await issue(undefined));
    }
    const pending = codes.get(body.get("code"));
    codes.delete(body.get("code"));
    const hash = createHash("sha256").update(body.get("code_verifier") ?? "").digest("base64url");
    if (!pending || pending.redirectUri !== body.get("redirect_uri") || pending.challenge !== hash) {
      return json(res, 400, { error: "invalid_grant" });
    }
    return json(res, 200, await issue(pending.nonce));
  }

  if (path === `/realms/master/protocol/openid-connect/logout`) {
    const target = url.searchParams.get("post_logout_redirect_uri");
    res.writeHead(302, { location: target === POST_LOGOUT ? target : POST_LOGOUT });
    return res.end();
  }
  json(res, 404, { error: "not_found" });
}).listen(PORT, () => console.log(`fake-idp on ${PORT}`));
