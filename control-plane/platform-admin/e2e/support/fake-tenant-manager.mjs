// 仅用于测试的假 tenant-manager（不得在生产路径引用）：OIDC Provider + /api/v1。
// OIDC：jwks、authorize（无 SSO cookie → 登录表单；有 → 自动放行）、token（client_secret_basic + PKCE S256、refresh 轮换）、
//       revoke、connect/logout（只回跳固定地址）。账号（仅测试）：admin / operator / auditor，密码见 SEED。
// API：按契约实现 users / tenants / members，权限与业务规则（409、最后一个管理员保护）与真实服务一致。
// 测试控制端点（POST）：/__test/reset（恢复种子数据并清空会话）、/__test/revoke-all（令牌全部失效，模拟授权被撤销）。
// 环境变量：FAKE_TM_PORT(4010)、FAKE_TM_CLIENT_ID、FAKE_TM_CLIENT_SECRET、FAKE_TM_POST_LOGOUT_URI、FAKE_TM_ACCESS_TOKEN_TTL（秒，默认 300）。
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

const PORT = Number(process.env.FAKE_TM_PORT ?? 4010);
const CLIENT_ID = process.env.FAKE_TM_CLIENT_ID ?? "platform-admin";
const CLIENT_SECRET = process.env.FAKE_TM_CLIENT_SECRET ?? "e2e-client-secret";
const POST_LOGOUT = process.env.FAKE_TM_POST_LOGOUT_URI ?? "http://localhost:3100/";
const ISSUER = `http://localhost:${PORT}`;
const TTL = Number(process.env.FAKE_TM_ACCESS_TOKEN_TTL ?? 300);
const SSO_COOKIE = "fake_tm_session";

const PERMISSIONS = {
  PLATFORM_ADMIN: ["USER_READ", "USER_WRITE", "ROLE_ASSIGN", "TENANT_READ", "TENANT_WRITE", "MEMBER_WRITE"],
  PLATFORM_OPERATOR: ["USER_READ", "TENANT_READ", "TENANT_WRITE", "MEMBER_WRITE"],
  PLATFORM_AUDITOR: ["USER_READ", "TENANT_READ"],
};
const SEED = [
  ["admin", "admin@example.com", "Admin User", "admin-password-1", ["PLATFORM_ADMIN"]],
  ["operator", "operator@example.com", "Operator User", "operator-password-1", ["PLATFORM_OPERATOR"]],
  ["auditor", "auditor@example.com", "Auditor User", "auditor-password-1", ["PLATFORM_AUDITOR"]],
];

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "e2e", alg: "RS256", use: "sig" };

let users, passwords, tenants, members, codes, accessTokens, refreshTokens, ssoSessions;
function reset() {
  users = new Map();
  passwords = new Map();
  tenants = new Map();
  members = new Map(); // tenantId -> Map(userId -> joinedAt)
  codes = new Map();
  accessTokens = new Map(); // token -> userId
  refreshTokens = new Map(); // token -> userId
  ssoSessions = new Map(); // ssoId -> userId
  for (const [username, email, displayName, password, roles] of SEED) {
    const u = { id: randomUUID(), username, email, displayName, status: "ACTIVE", platformRoles: roles, createdAt: new Date().toISOString() };
    users.set(u.id, u);
    passwords.set(u.id, password);
  }
}
reset();

const cookieOf = (req, name) => (req.headers.cookie ?? "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(body));
};
const problem = (res, status, detail, extra = {}) =>
  json(res, status, { type: "about:blank", title: String(status), status, ...(detail ? { detail } : {}) }, { "content-type": "application/problem+json", ...extra });
const readBody = async (req) => {
  let data = "";
  for await (const c of req) data += c;
  return data;
};

function loginForm(qs, error) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>登录 · tenant-manager</title></head>
<body style="font-family:sans-serif;max-width:360px;margin:64px auto;padding:0 16px"><main>
<h1>登录</h1>
${error ? `<p role="alert" style="color:#9b1c1c">${esc(error)}</p>` : ""}
<form method="post" action="/login">
<input type="hidden" name="qs" value="${esc(qs)}">
<p><label>用户名或邮箱 <input name="username" autocomplete="username" required></label></p>
<p><label>密码 <input name="password" type="password" autocomplete="current-password" required></label></p>
<button type="submit">登录</button></form></main></body></html>`;
}

const sign = (claims, sub, aud, ttl) =>
  new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "e2e" }).setIssuer(ISSUER).setSubject(sub).setAudience(aud).setIssuedAt().setExpirationTime(ttl).sign(privateKey);

async function issue(userId, nonce) {
  const at = `at-${randomUUID()}`;
  const rt = `rt-${randomUUID()}`;
  accessTokens.set(at, userId);
  refreshTokens.set(rt, userId);
  const body = { access_token: at, refresh_token: rt, token_type: "Bearer", expires_in: TTL };
  if (nonce) body.id_token = await sign({ nonce }, userId, CLIENT_ID, "5m");
  return body;
}

function approve(res, p, userId) {
  const code = randomUUID();
  codes.set(code, { nonce: p.get("nonce"), challenge: p.get("code_challenge"), redirectUri: p.get("redirect_uri"), userId });
  const back = new URL(p.get("redirect_uri"));
  back.searchParams.set("code", code);
  back.searchParams.set("state", p.get("state"));
  res.writeHead(302, { location: back.href });
  res.end();
}
const validAuthRequest = (p) => p.get("client_id") === CLIENT_ID && p.get("response_type") === "code" && p.get("code_challenge_method") === "S256";

// ---------- /api/v1 ----------
const rolesOf = (u) => u.platformRoles;
const permsOf = (u) => [...new Set(rolesOf(u).flatMap((r) => PERMISSIONS[r] ?? []))];
const page = (items, url) => {
  const pg = Number(url.searchParams.get("page") ?? 0);
  const size = Number(url.searchParams.get("size") ?? 20);
  return { items: items.slice(pg * size, pg * size + size), page: pg, size, total: items.length };
};
const adminCount = () => [...users.values()].filter((u) => u.status === "ACTIVE" && u.platformRoles.includes("PLATFORM_ADMIN")).length;
const ID = "([0-9a-f-]{36})";

async function api(req, res, url) {
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const me = users.get(accessTokens.get(token));
  if (!me || me.status !== "ACTIVE") return problem(res, 401, undefined, { "www-authenticate": "Bearer" });
  const perms = permsOf(me);
  const need = (p) => perms.includes(p) || (problem(res, 403, "权限不足"), false);
  const path = url.pathname.replace("/api/v1", "");
  const m = req.method;
  const text = ["POST", "PUT", "PATCH"].includes(m) ? await readBody(req) : "";
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    return problem(res, 400, "请求体不是合法 JSON");
  }
  let r;

  if (path === "/me" && m === "GET") return json(res, 200, { id: me.id, username: me.username, displayName: me.displayName, platformRoles: rolesOf(me), permissions: perms });

  if (path === "/users" && m === "GET") {
    if (!need("USER_READ")) return;
    const q = url.searchParams.get("q")?.toLowerCase();
    const st = url.searchParams.get("status");
    const items = [...users.values()]
      .filter((u) => (!q || [u.username, u.email, u.displayName].some((f) => f.toLowerCase().includes(q))) && (!st || u.status === st))
      .sort((a, b) => a.username.localeCompare(b.username));
    return json(res, 200, page(items, url));
  }
  if (path === "/users" && m === "POST") {
    if (!need("USER_WRITE")) return;
    const { username, email, displayName, password, platformRoles = [] } = body;
    if (!/^[A-Za-z0-9._-]{3,64}$/.test(username ?? "")) return problem(res, 400, "用户名需为 3–64 位字母、数字、点、下划线或连字符，且不得包含 @");
    if (!password || password.length < 12 || Buffer.byteLength(password) > 72) return problem(res, 400, "密码需至少 12 个字符，且不超过 72 字节");
    if ([...users.values()].some((u) => u.username.toLowerCase() === username.toLowerCase())) return problem(res, 409, "用户名已被使用");
    if ([...users.values()].some((u) => u.email.toLowerCase() === (email ?? "").toLowerCase())) return problem(res, 409, "邮箱已被使用");
    if (platformRoles.length > 0 && !perms.includes("ROLE_ASSIGN")) return problem(res, 403, "权限不足");
    const u = { id: randomUUID(), username, email, displayName, status: "ACTIVE", platformRoles, createdAt: new Date().toISOString() };
    users.set(u.id, u);
    passwords.set(u.id, password);
    return json(res, 201, u);
  }
  if ((r = path.match(new RegExp(`^/users/${ID}(/.*)?$`)))) {
    const u = users.get(r[1]);
    const sub = r[2] ?? "";
    if (sub === "" && m === "GET") {
      if (!need("USER_READ")) return;
      return u ? json(res, 200, u) : problem(res, 404, "用户不存在");
    }
    if (sub === "/tenants" && m === "GET") {
      if (!need("TENANT_READ")) return;
      if (!u) return problem(res, 404, "用户不存在");
      return json(res, 200, [...tenants.values()].filter((t) => members.get(t.id)?.has(u.id)));
    }
    if (m === "PATCH" || m === "PUT") {
      const perm = sub === "/platform-roles" ? "ROLE_ASSIGN" : "USER_WRITE";
      if (!need(perm)) return;
      if (!u) return problem(res, 404, "用户不存在");
      if (sub === "" && m === "PATCH") {
        if (body.username && [...users.values()].some((x) => x.id !== u.id && x.username.toLowerCase() === body.username.toLowerCase())) return problem(res, 409, "用户名已被使用");
        if (body.email && [...users.values()].some((x) => x.id !== u.id && x.email.toLowerCase() === body.email.toLowerCase())) return problem(res, 409, "邮箱已被使用");
        Object.assign(u, Object.fromEntries(["username", "email", "displayName"].filter((k) => body[k]).map((k) => [k, body[k]])));
        return json(res, 200, u);
      }
      if (sub === "/status" && m === "PUT") {
        if (body.status === "DISABLED" && u.platformRoles.includes("PLATFORM_ADMIN") && u.status === "ACTIVE" && adminCount() <= 1) return problem(res, 409, "不能停用最后一个平台管理员");
        u.status = body.status;
        if (u.status === "DISABLED") for (const [t, id] of accessTokens) if (id === u.id) accessTokens.delete(t);
        return json(res, 200, u);
      }
      if (sub === "/password" && m === "PUT") {
        if (!body.password || body.password.length < 12 || Buffer.byteLength(body.password) > 72) return problem(res, 400, "密码需至少 12 个字符，且不超过 72 字节");
        passwords.set(u.id, body.password);
        for (const map of [accessTokens, refreshTokens]) for (const [t, id] of map) if (id === u.id) map.delete(t);
        res.writeHead(204);
        return res.end();
      }
      if (sub === "/platform-roles" && m === "PUT") {
        const roles = body.roles ?? [];
        if (u.platformRoles.includes("PLATFORM_ADMIN") && !roles.includes("PLATFORM_ADMIN") && u.status === "ACTIVE" && adminCount() <= 1) return problem(res, 409, "不能移除最后一个平台管理员");
        u.platformRoles = roles;
        return json(res, 200, u);
      }
    }
  }

  if (path === "/tenants" && m === "GET") {
    if (!need("TENANT_READ")) return;
    const q = url.searchParams.get("q")?.toLowerCase();
    const st = url.searchParams.get("status");
    const items = [...tenants.values()].filter((t) => (!q || [t.name, t.slug].some((f) => f.toLowerCase().includes(q))) && (!st || t.status === st));
    return json(res, 200, page(items, url));
  }
  if (path === "/tenants" && m === "POST") {
    if (!need("TENANT_WRITE")) return;
    if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(body.slug ?? "")) return problem(res, 400, "slug 只能包含小写字母、数字和连字符，长度 2–63，且以字母或数字开头");
    if (!body.name) return problem(res, 400, "租户名称不能为空且不超过 100 个字符");
    if ([...tenants.values()].some((t) => t.slug === body.slug)) return problem(res, 409, "slug 已被使用");
    const t = { id: randomUUID(), slug: body.slug, name: body.name, status: "ACTIVE", createdAt: new Date().toISOString() };
    tenants.set(t.id, t);
    members.set(t.id, new Map());
    return json(res, 201, t);
  }
  if ((r = path.match(new RegExp(`^/tenants/${ID}(/.*)?$`)))) {
    const t = tenants.get(r[1]);
    const sub = r[2] ?? "";
    const write = m !== "GET";
    const perm = sub.startsWith("/members") && write ? "MEMBER_WRITE" : write ? "TENANT_WRITE" : "TENANT_READ";
    if (!need(perm)) return;
    if (!t) return problem(res, 404, "租户不存在");
    if (sub === "" && m === "GET") return json(res, 200, t);
    if (sub === "" && m === "PATCH") {
      if (!body.name) return problem(res, 400, "租户名称不能为空且不超过 100 个字符");
      t.name = body.name;
      return json(res, 200, t);
    }
    if (sub === "/status" && m === "PUT") {
      t.status = body.status;
      return json(res, 200, t);
    }
    if (sub === "/members" && m === "GET") {
      const items = [...members.get(t.id)].map(([uid, joinedAt]) => ({ userId: uid, username: users.get(uid).username, displayName: users.get(uid).displayName, joinedAt }));
      return json(res, 200, page(items, url));
    }
    if (sub === "/members" && m === "POST") {
      const u = users.get(body.userId);
      if (!u) return problem(res, 404, "用户不存在");
      if (t.status !== "ACTIVE") return problem(res, 409, "租户已停用，不能添加成员");
      if (u.status !== "ACTIVE") return problem(res, 409, "用户已停用，不能加入租户");
      if (members.get(t.id).has(u.id)) return problem(res, 409, "该用户已是此租户成员");
      const joinedAt = new Date().toISOString();
      members.get(t.id).set(u.id, joinedAt);
      return json(res, 201, { userId: u.id, username: u.username, displayName: u.displayName, joinedAt });
    }
    if ((r = sub.match(new RegExp(`^/members/${ID}$`))) && m === "DELETE") {
      if (!members.get(t.id).delete(r[1])) return problem(res, 404, "该用户不是此租户成员");
      res.writeHead(204);
      return res.end();
    }
  }
  return problem(res, 404, "接口不存在");
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;
  if (path === "/health") return json(res, 200, { status: "UP" });
  if (path === "/oauth2/jwks") return json(res, 200, { keys: [jwk] });
  if (path.startsWith("/api/v1/")) return api(req, res, url);

  if (path === "/oauth2/authorize") {
    const p = url.searchParams;
    if (!validAuthRequest(p)) return json(res, 400, { error: "invalid_request" });
    const sso = ssoSessions.get(cookieOf(req, SSO_COOKIE));
    if (sso && users.get(sso)?.status === "ACTIVE") return approve(res, p, sso); // SSO：已有登录会话，自动放行
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(loginForm(url.search.slice(1)));
  }
  if (path === "/login" && req.method === "POST") {
    const form = new URLSearchParams(await readBody(req));
    const qs = form.get("qs") ?? "";
    const p = new URLSearchParams(qs);
    if (!validAuthRequest(p)) return json(res, 400, { error: "invalid_request" });
    const login = (form.get("username") ?? "").toLowerCase();
    const u = [...users.values()].find((x) => x.username.toLowerCase() === login || x.email.toLowerCase() === login);
    if (!u || u.status !== "ACTIVE" || passwords.get(u.id) !== form.get("password")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(loginForm(qs, "用户名或密码错误")); // 同一提示，不区分未知账号与错误密码
    }
    const ssoId = randomUUID();
    ssoSessions.set(ssoId, u.id);
    res.setHeader("set-cookie", `${SSO_COOKIE}=${ssoId}; Path=/; HttpOnly; SameSite=Lax`);
    return approve(res, p, u.id);
  }
  if (path === "/oauth2/token" && req.method === "POST") {
    const body = new URLSearchParams(await readBody(req));
    if (req.headers.authorization !== `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`) return json(res, 401, { error: "invalid_client" });
    if (body.get("grant_type") === "refresh_token") {
      const uid = refreshTokens.get(body.get("refresh_token"));
      refreshTokens.delete(body.get("refresh_token")); // 轮换：旧的用后即失效
      if (!uid || users.get(uid)?.status !== "ACTIVE") return json(res, 400, { error: "invalid_grant" });
      return json(res, 200, await issue(uid, undefined));
    }
    const pending = codes.get(body.get("code"));
    codes.delete(body.get("code"));
    const hash = createHash("sha256").update(body.get("code_verifier") ?? "").digest("base64url");
    if (!pending || pending.redirectUri !== body.get("redirect_uri") || pending.challenge !== hash) return json(res, 400, { error: "invalid_grant" });
    return json(res, 200, await issue(pending.userId, pending.nonce));
  }
  if (path === "/oauth2/revoke" && req.method === "POST") {
    const body = new URLSearchParams(await readBody(req));
    refreshTokens.delete(body.get("token"));
    res.writeHead(200);
    return res.end();
  }
  if (path === "/connect/logout") {
    const sso = cookieOf(req, SSO_COOKIE);
    if (sso) ssoSessions.delete(sso); // 结束登录会话，后续再登录需重新输入凭据
    const ok = url.searchParams.get("client_id") === CLIENT_ID && url.searchParams.get("id_token_hint");
    res.writeHead(302, { location: ok ? POST_LOGOUT : "/", "set-cookie": `${SSO_COOKIE}=; Path=/; Max-Age=0; HttpOnly` });
    return res.end();
  }

  if (path.startsWith("/__test/") && req.method === "POST") {
    if (path === "/__test/reset") reset();
    else if (path === "/__test/revoke-all") {
      accessTokens.clear();
      refreshTokens.clear();
    } else return json(res, 404, { error: "not_found" });
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: "not_found" });
}).listen(PORT, () => console.log(`fake-tenant-manager on ${PORT}`));
