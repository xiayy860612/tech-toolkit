// 仅用于测试的假 platform-service（不得在生产路径引用），模拟 R11 的真实行为：
// - client secret 只在这里（FAKE_IDP_CLIENT_SECRET）；state/nonce/PKCE 由这里生成并封进 attempt。
// - 令牌只存在这里的内存会话里；POST /api/v1/oidc/session 只返回不透明会话 id（web 拿不到任何令牌）。
// - 业务接口与 logout 用 `Authorization: Session <id>`：这里查会话、执行空闲/绝对期、必要时对假 IdP 续期。
// - POST /api/v1/oidc/{login,session,logout}。假实现里 attempt 仅用 base64url 编码，真实 service 为 AES-GCM 加密。
// - 测试控制：POST /__test/expire-idle（把所有会话的"上次活动"推到很早以前）。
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
const SESSION_IDLE_MS = Number(process.env.FAKE_SESSION_IDLE_MS ?? 30 * 60_000);
const SESSION_ABSOLUTE_MS = Number(process.env.FAKE_SESSION_ABSOLUTE_MS ?? 8 * 3_600_000);
const REFRESH_SKEW_MS = 2_000;
/** 会话：id -> { sub, createdAt, lastAccessedAt, accessToken, refreshToken, idToken, expiresAt } */
const sessions = new Map();
const jwks = createRemoteJWKSet(new URL(`${OIDC}/certs`));

const send = (res, status, body, type = "application/json") => {
  res.writeHead(status, { "content-type": type, ...(status === 401 ? { "www-authenticate": "Session" } : {}) });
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

const sessionIdOf = (req) => /^Session (.+)$/.exec(req.headers.authorization ?? "")?.[1];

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
  if (path === "session") {
    const a = unb64(body.attempt);
    if (!a || a.exp < Date.now() || !body.state || a.state !== body.state || !body.code) return problem(res, 400, "Bad Request");
    try {
      const t = await idpToken({ grant_type: "authorization_code", code: body.code, redirect_uri: a.redirectUri, code_verifier: a.verifier });
      const { payload } = await jwtVerify(t.id_token, jwks, { issuer: ISSUER, audience: CLIENT_ID });
      if (payload.nonce !== a.nonce) return problem(res, 400, "Bad Request");
      const id = randomBytes(32).toString("base64url"); // 每次登录一个新的不透明 id
      const now = Date.now();
      sessions.set(id, {
        sub: payload.sub,
        createdAt: now,
        lastAccessedAt: now,
        accessToken: t.access_token,
        refreshToken: t.refresh_token,
        idToken: t.id_token,
        expiresAt: now + (t.expires_in ?? 60) * 1000,
      });
      return send(res, 200, { sessionId: id, sub: payload.sub });
    } catch (e) {
      return e.message === "unavailable" ? problem(res, 502, "Bad Gateway") : problem(res, 400, "Bad Request");
    }
  }
  if (path === "logout") {
    const id = sessionIdOf(req);
    if (!id) return problem(res, 401, "Unauthorized");
    if (body.postLogoutRedirectUri !== ALLOWED_POST_LOGOUT) return problem(res, 400, "Bad Request");
    const s = sessions.get(id);
    sessions.delete(id); // 会话不存在也返回 200
    const u = new URL(`${OIDC}/logout`);
    u.searchParams.set("client_id", CLIENT_ID);
    u.searchParams.set("post_logout_redirect_uri", body.postLogoutRedirectUri);
    if (s?.idToken) u.searchParams.set("id_token_hint", s.idToken);
    return send(res, 200, { url: u.href });
  }
  return problem(res, 404, "Not Found");
}

/** 取会话：执行空闲/绝对期、续期；返回会话，或已写出 401/502 响应并返回 null */
async function liveSession(req, res) {
  const id = sessionIdOf(req);
  const s = id && sessions.get(id);
  if (!s) return problem(res, 401, "Unauthorized"), null;
  const now = Date.now();
  if (now - s.createdAt >= SESSION_ABSOLUTE_MS || now - s.lastAccessedAt >= SESSION_IDLE_MS) {
    sessions.delete(id);
    return problem(res, 401, "Unauthorized"), null;
  }
  s.lastAccessedAt = now;
  if (s.expiresAt - now < REFRESH_SKEW_MS) {
    try {
      const t = await idpToken({ grant_type: "refresh_token", refresh_token: String(s.refreshToken ?? "") });
      Object.assign(s, {
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? s.refreshToken,
        idToken: t.id_token ?? s.idToken,
        expiresAt: now + (t.expires_in ?? 60) * 1000,
      });
    } catch (e) {
      if (e.message === "unavailable") return problem(res, 502, "Bad Gateway"), null; // 会话保留
      sessions.delete(id); // 续期被拒：销毁会话
      return problem(res, 401, "Unauthorized"), null;
    }
  }
  return s;
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/actuator/health") return send(res, 200, { status: "UP" });
  if (url.pathname === "/__test/expire-idle" && req.method === "POST") {
    for (const s of sessions.values()) s.lastAccessedAt = 0;
    return send(res, 200, { ok: true });
  }
  const m0 = /^\/api\/v1\/oidc\/(login|session|logout)$/.exec(url.pathname);
  if (m0 && req.method === "POST") return oidcRoute(req, res, m0[1]);
  if (url.pathname !== "/api/v1/me") return send(res, 404, { title: "Not Found", status: 404 });
  const s = await liveSession(req, res);
  if (!s) return;
  try {
    const { payload } = await jwtVerify(s.accessToken, jwks, { issuer: ISSUER });
    if (payload.azp !== CLIENT_ID) throw new Error("bad azp");
    send(res, 200, { sub: payload.sub, username: "alice", displayName: "Alice Admin", email: "alice@example.com", initial: "A" });
  } catch {
    send(res, 401, { type: "about:blank", title: "Unauthorized", status: 401 }, "application/problem+json");
  }
}).listen(PORT, () => console.log(`fake-service on ${PORT}`));
