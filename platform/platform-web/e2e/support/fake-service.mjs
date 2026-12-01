// 仅用于测试的假 platform-service（不得在生产路径引用）。
// - GET /api/v1/me：用假 IdP 的 JWKS 校验 Bearer 令牌（签名、iss、azp），返回固定用户。
// - POST /api/v1/oidc/{login,token,refresh,logout-url}：模拟真实 service 的行为——client secret 只在这里
//   （FAKE_IDP_CLIENT_SECRET），state/nonce/PKCE 由这里生成并封进 attempt，换令牌与续期由这里对假 IdP 完成。
//   假实现里 attempt 仅用 base64url 编码，真实 service 为 AES-GCM 加密。
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { createRemoteJWKSet, jwtVerify } from "jose";

const PORT = Number(process.env.FAKE_SERVICE_PORT ?? 4020);
const IDP = process.env.FAKE_IDP_URL ?? "http://localhost:4010";
const ISSUER = process.env.FAKE_IDP_ISSUER ?? `${IDP}/realms/master`;
const OIDC = `${ISSUER}/protocol/openid-connect`;
const CLIENT_ID = process.env.FAKE_IDP_CLIENT_ID ?? "s2u2m-platform";
const CLIENT_SECRET = process.env.FAKE_IDP_CLIENT_SECRET ?? "e2e-client-secret";
const WEB = process.env.FAKE_WEB_URL ?? "http://localhost:3100";
const ALLOWED_REDIRECT = `${WEB}/auth/callback`;
const ALLOWED_POST_LOGOUT = `${WEB}/`;
const ATTEMPT_TTL_MS = 10 * 60_000;
const jwks = createRemoteJWKSet(new URL(`${OIDC}/certs`));

const send = (res, status, body, type = "application/json") => {
  res.writeHead(status, { "content-type": type, ...(status === 401 ? { "www-authenticate": "Bearer" } : {}) });
  res.end(JSON.stringify(body));
};
const problem = (res, status, title) => send(res, status, { type: "about:blank", title, status }, "application/problem+json");
const readJson = async (req) => {
  let data = "";
  for await (const c of req) data += c;
  try {
    return JSON.parse(data || "{}");
  } catch {
    return {};
  }
};
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const unb64 = (s) => {
  try {
    return JSON.parse(Buffer.from(String(s), "base64url").toString("utf8"));
  } catch {
    return null;
  }
};

/** 向假 IdP 的 token 端点 POST；网络错误/5xx 抛 "unavailable"，4xx 抛 "rejected" */
async function idpToken(form) {
  let r;
  try {
    r = await fetch(`${OIDC}/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...form, client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
    });
  } catch {
    throw new Error("unavailable");
  }
  if (r.status >= 500) throw new Error("unavailable");
  if (r.status !== 200) throw new Error("rejected");
  return r.json();
}

const tokenSet = (t, sub) => ({
  ...(sub ? { sub } : {}),
  accessToken: t.access_token,
  ...(t.refresh_token ? { refreshToken: t.refresh_token } : {}),
  ...(t.id_token ? { idToken: t.id_token } : {}),
  expiresIn: t.expires_in ?? 60,
});

async function oidcRoute(req, res, path) {
  const body = await readJson(req);
  if (path === "login") {
    if (body.redirectUri !== ALLOWED_REDIRECT) return problem(res, 400, "Bad Request");
    const state = randomBytes(24).toString("base64url");
    const nonce = randomBytes(24).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    const u = new URL(`${OIDC}/auth`);
    u.search = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: body.redirectUri,
      scope: "openid profile email",
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();
    return send(res, 200, {
      authorizationUrl: u.href,
      attempt: b64({ state, nonce, verifier, redirectUri: body.redirectUri, exp: Date.now() + ATTEMPT_TTL_MS }),
    });
  }
  if (path === "token") {
    const a = unb64(body.attempt);
    if (!a || a.exp < Date.now() || !body.state || a.state !== body.state || !body.code) return problem(res, 400, "Bad Request");
    try {
      const t = await idpToken({ grant_type: "authorization_code", code: body.code, redirect_uri: a.redirectUri, code_verifier: a.verifier });
      const { payload } = await jwtVerify(t.id_token, jwks, { issuer: ISSUER, audience: CLIENT_ID });
      if (payload.nonce !== a.nonce) return problem(res, 400, "Bad Request");
      return send(res, 200, tokenSet(t, payload.sub));
    } catch (e) {
      return e.message === "unavailable" ? problem(res, 502, "Bad Gateway") : problem(res, 400, "Bad Request");
    }
  }
  if (path === "refresh") {
    try {
      return send(res, 200, tokenSet(await idpToken({ grant_type: "refresh_token", refresh_token: String(body.refreshToken ?? "") })));
    } catch (e) {
      return e.message === "unavailable" ? problem(res, 502, "Bad Gateway") : problem(res, 401, "Unauthorized");
    }
  }
  if (path === "logout-url") {
    if (body.postLogoutRedirectUri !== ALLOWED_POST_LOGOUT) return problem(res, 400, "Bad Request");
    const u = new URL(`${OIDC}/logout`);
    u.searchParams.set("client_id", CLIENT_ID);
    u.searchParams.set("post_logout_redirect_uri", body.postLogoutRedirectUri);
    if (body.idToken) u.searchParams.set("id_token_hint", body.idToken);
    return send(res, 200, { url: u.href });
  }
  return problem(res, 404, "Not Found");
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/actuator/health") return send(res, 200, { status: "UP" });
  const m0 = /^\/api\/v1\/oidc\/(login|token|refresh|logout-url)$/.exec(url.pathname);
  if (m0 && req.method === "POST") return oidcRoute(req, res, m0[1]);
  if (url.pathname !== "/api/v1/me") return send(res, 404, { title: "Not Found", status: 404 });
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
  try {
    if (!m) throw new Error("missing");
    const { payload } = await jwtVerify(m[1], jwks, { issuer: ISSUER });
    if (payload.azp !== CLIENT_ID) throw new Error("bad azp");
    send(res, 200, { sub: payload.sub, username: "alice", displayName: "Alice Admin", email: "alice@example.com", initial: "A" });
  } catch {
    send(res, 401, { type: "about:blank", title: "Unauthorized", status: 401 }, "application/problem+json");
  }
}).listen(PORT, () => console.log(`fake-service on ${PORT}`));
