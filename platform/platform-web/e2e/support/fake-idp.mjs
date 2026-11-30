// 仅用于测试的假 IdP（不得在生产路径引用）。模拟 Keycloak 的 OIDC 端点：
// discovery、jwks、authorize（无 IdP 会话 → 登录表单；有会话 → 自动放行，模拟 SSO）、
// token（校验 client 认证与 PKCE S256；refresh 在 IdP 会话结束后返回 invalid_grant）、end_session（清除 IdP 会话）。
// 固定测试账号：alice / alice-pw，其余一律"用户名或密码错误"。
// 测试控制端点（POST）：/__test/reset、/__test/end-sessions、/__test/unavailable?on=1|0。
// 环境变量：FAKE_IDP_PORT(4010)、FAKE_IDP_CLIENT_SECRET、FAKE_IDP_CLIENT_ID、FAKE_IDP_POST_LOGOUT_URI、
// FAKE_IDP_ACCESS_TOKEN_TTL（秒，默认 300）。
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

const PORT = Number(process.env.FAKE_IDP_PORT ?? 4010);
const CLIENT_ID = process.env.FAKE_IDP_CLIENT_ID ?? "s2u2m-platform";
const CLIENT_SECRET = process.env.FAKE_IDP_CLIENT_SECRET ?? "e2e-client-secret";
const POST_LOGOUT = process.env.FAKE_IDP_POST_LOGOUT_URI ?? "http://localhost:3100/";
const ISSUER = `http://localhost:${PORT}/realms/master`;
const OIDC = `${ISSUER}/protocol/openid-connect`;
const TTL = Number(process.env.FAKE_IDP_ACCESS_TOKEN_TTL ?? 300);
const TEST_USERNAME = "alice";
const TEST_PASSWORD = "alice-pw";
const SSO_COOKIE = "fake_idp_session";
const USER = { sub: "e2e-user-1", preferred_username: "alice", name: "Alice Admin", email: "alice@example.com" };

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "e2e", alg: "RS256", use: "sig" };
const codes = new Map(); // code -> { nonce, challenge, redirectUri, ssoId }
const refreshTokens = new Map(); // refresh token -> ssoId
const ssoSessions = new Set(); // 存活的 IdP 会话 id
let unavailable = false; // true 时 token 端点直接断开连接（模拟网络错误）

const cookieOf = (req, name) => (req.headers.cookie ?? "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function loginForm(qs, error) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>登录 · 假 IdP</title></head>
<body style="font-family:sans-serif;max-width:360px;margin:64px auto;padding:0 16px"><main>
<h1>登录到平台</h1>
${error ? `<p role="alert" style="color:#9b1c1c">${esc(error)}</p>` : ""}
<form method="post" action="${OIDC}/login-actions">
<input type="hidden" name="qs" value="${esc(qs)}">
<p><label>用户名 <input name="username" autocomplete="username" required></label></p>
<p><label>密码 <input name="password" type="password" autocomplete="current-password" required></label></p>
<button type="submit">登录</button></form></main></body></html>`;
}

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

async function issue(nonce, ssoId) {
  const refresh = `rt-${randomUUID()}`;
  refreshTokens.set(refresh, ssoId);
  return {
    access_token: await sign({ azp: CLIENT_ID, ...USER }, "account", `${TTL}s`),
    id_token: await sign({ ...(nonce ? { nonce } : {}), ...USER }, CLIENT_ID, `${TTL}s`),
    refresh_token: refresh,
    token_type: "Bearer",
    expires_in: TTL,
  };
}

/** 校验授权请求参数，通过则签发 code 并 302 回 redirect_uri（带 code 与原 state） */
function approve(res, p, ssoId) {
  const code = randomUUID();
  codes.set(code, { nonce: p.get("nonce"), challenge: p.get("code_challenge"), redirectUri: p.get("redirect_uri"), ssoId });
  const back = new URL(p.get("redirect_uri"));
  back.searchParams.set("code", code);
  back.searchParams.set("state", p.get("state"));
  res.writeHead(302, { location: back.href });
  res.end();
}

const validAuthRequest = (p) =>
  p.get("client_id") === CLIENT_ID && p.get("response_type") === "code" && p.get("code_challenge_method") === "S256";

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
    if (!validAuthRequest(p)) return json(res, 400, { error: "invalid_request" });
    const sso = cookieOf(req, SSO_COOKIE);
    if (sso && ssoSessions.has(sso)) return approve(res, p, sso); // SSO：已有 IdP 会话，自动放行
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(loginForm(url.search.slice(1)));
  }

  if (path === `/realms/master/protocol/openid-connect/login-actions` && req.method === "POST") {
    const form = await readForm(req);
    const qs = form.get("qs") ?? "";
    const p = new URLSearchParams(qs);
    if (!validAuthRequest(p)) return json(res, 400, { error: "invalid_request" });
    if (form.get("username") !== TEST_USERNAME || form.get("password") !== TEST_PASSWORD) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(loginForm(qs, "用户名或密码错误"));
    }
    const ssoId = randomUUID();
    ssoSessions.add(ssoId);
    res.setHeader("set-cookie", `${SSO_COOKIE}=${ssoId}; Path=/; HttpOnly; SameSite=Lax`);
    return approve(res, p, ssoId);
  }

  if (path === `/realms/master/protocol/openid-connect/token` && req.method === "POST") {
    if (unavailable) return req.socket.destroy(); // 模拟 IdP 不可达
    const body = await readForm(req);
    const basic = req.headers.authorization;
    const secretOk =
      body.get("client_secret") === CLIENT_SECRET ||
      basic === `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`;
    if (!secretOk) return json(res, 401, { error: "invalid_client" });
    if (body.get("grant_type") === "refresh_token") {
      const ssoId = refreshTokens.get(body.get("refresh_token"));
      refreshTokens.delete(body.get("refresh_token"));
      // IdP 会话已结束（退出或被管理员结束）→ invalid_grant
      if (!ssoId || !ssoSessions.has(ssoId)) return json(res, 400, { error: "invalid_grant" });
      return json(res, 200, await issue(undefined, ssoId));
    }
    const pending = codes.get(body.get("code"));
    codes.delete(body.get("code"));
    const hash = createHash("sha256").update(body.get("code_verifier") ?? "").digest("base64url");
    if (!pending || pending.redirectUri !== body.get("redirect_uri") || pending.challenge !== hash) {
      return json(res, 400, { error: "invalid_grant" });
    }
    return json(res, 200, await issue(pending.nonce, pending.ssoId));
  }

  if (path === `/realms/master/protocol/openid-connect/logout`) {
    const sso = cookieOf(req, SSO_COOKIE);
    if (sso) ssoSessions.delete(sso); // 结束 IdP 会话，后续再登录需重新输入凭据
    // 只回跳固定地址，忽略请求里的其他值
    res.writeHead(302, { location: POST_LOGOUT, "set-cookie": `${SSO_COOKIE}=; Path=/; Max-Age=0; HttpOnly` });
    return res.end();
  }

  // 测试控制端点（仅测试用）
  if (path.startsWith("/__test/") && req.method === "POST") {
    if (path === "/__test/reset") {
      ssoSessions.clear();
      refreshTokens.clear();
      codes.clear();
      unavailable = false;
    } else if (path === "/__test/end-sessions") {
      ssoSessions.clear();
    } else if (path === "/__test/unavailable") {
      unavailable = url.searchParams.get("on") === "1";
    } else return json(res, 404, { error: "not_found" });
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: "not_found" });
}).listen(PORT, () => console.log(`fake-idp on ${PORT}`));
