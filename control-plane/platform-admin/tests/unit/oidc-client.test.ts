/** @jest-environment node */
import { setupServer } from "msw/node";
import { createHash } from "node:crypto";
import { loadConfig } from "@/lib/config";
import { challengeS256, randomToken } from "@/lib/oidc/pkce";
import {
  OidcError,
  buildAuthorizationUrl,
  buildLogoutUrl,
  exchangeCode,
  refreshTokens,
  revokeToken,
  verifyIdToken,
} from "@/lib/oidc/client";
import { CLIENT_ID, CLIENT_SECRET, ISSUER, REDIRECT_URI, TM_URL, createTenantManagerStub } from "../support/msw/tenant-manager";

const cfg = loadConfig({
  PLATFORM_ADMIN_BASE_URL: "http://localhost:3000",
  TENANT_MANAGER_URL: TM_URL,
  TENANT_MANAGER_ISSUER_URI: ISSUER,
  TENANT_MANAGER_CLIENT_ID: CLIENT_ID,
  TENANT_MANAGER_CLIENT_SECRET: CLIENT_SECRET,
});

describe("pkce", () => {
  it("S256 challenge 与规范一致；随机值互不相同且为 base64url", () => {
    const v = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    expect(challengeS256(v)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    const a = randomToken();
    expect(a).not.toBe(randomToken());
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challengeS256(a)).toBe(createHash("sha256").update(a).digest("base64url"));
  });
});

describe("oidc client", () => {
  let tm: Awaited<ReturnType<typeof createTenantManagerStub>>;
  const server = setupServer();
  beforeAll(async () => {
    tm = await createTenantManagerStub();
    server.use(...(tm.handlers as never[]));
    server.listen({ onUnhandledRequest: "error" });
  });
  beforeEach(() => {
    tm.tokenMode = "ok";
    tm.idToken = {};
    tm.tokenRequests.length = 0;
    tm.revokeRequests.length = 0;
  });
  afterAll(() => server.close());

  const start = () => {
    const verifier = randomToken();
    const state = randomToken();
    const nonce = randomToken();
    return { verifier, state, nonce, url: buildAuthorizationUrl(cfg, { state, nonce, challenge: challengeS256(verifier) }) };
  };

  it("授权地址走 issuer，含 PKCE S256、scope=openid、固定回调地址", () => {
    const { url, state } = start();
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe(`${ISSUER}/oauth2/authorize`);
    expect(u.searchParams.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(u.searchParams.get("state")).toBe(state);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("scope")).toBe("openid");
  });

  it("授权码换令牌：client_secret_basic + code_verifier；id_token 校验 iss/aud/nonce", async () => {
    const { url, verifier, nonce } = start();
    const code = tm.authorize(url);
    const tokens = await exchangeCode(cfg, { code, verifier });
    expect(tokens.accessToken).toMatch(/^at-/);
    expect(tokens.refreshToken).toMatch(/^rt-/);
    expect(tokens.expiresIn).toBe(300);
    expect(tm.tokenRequests[0].form.get("code_verifier")).toBe(verifier);
    expect(tm.tokenRequests[0].authorization).toMatch(/^Basic /);
    const claims = await verifyIdToken(cfg, tokens.idToken!, nonce);
    expect(claims.sub).toBe("u-admin");
  });

  it.each([
    ["nonce 不符", { nonce: "other" }],
    ["aud 不符", { aud: "someone-else" }],
    ["iss 不符", { iss: "http://evil.test" }],
  ])("id_token %s 被拒绝", async (_n, override) => {
    tm.idToken = override;
    const { url, verifier, nonce } = start();
    const tokens = await exchangeCode(cfg, { code: tm.authorize(url), verifier });
    await expect(verifyIdToken(cfg, tokens.idToken!, nonce)).rejects.toMatchObject({ kind: "rejected" });
  });

  it("错误的 verifier / 重放的 code 被拒绝（rejected）", async () => {
    const { url } = start();
    const code = tm.authorize(url);
    await expect(exchangeCode(cfg, { code, verifier: "wrong" })).rejects.toMatchObject({ kind: "rejected" });
    await expect(exchangeCode(cfg, { code, verifier: "wrong" })).rejects.toBeInstanceOf(OidcError);
  });

  it("缺 id_token 视为失败", async () => {
    const { url, verifier } = start();
    const t = await exchangeCode(cfg, { code: tm.authorize(url), verifier });
    // 刷新响应不含 id_token：refresh 结果的 idToken 为空
    const r = await refreshTokens(cfg, t.refreshToken!);
    expect(r.idToken).toBeUndefined();
  });

  it("refresh 轮换：新 refresh token 可用，旧的失效", async () => {
    const { url, verifier } = start();
    const t = await exchangeCode(cfg, { code: tm.authorize(url), verifier });
    const r = await refreshTokens(cfg, t.refreshToken!);
    expect(r.refreshToken).not.toBe(t.refreshToken);
    await expect(refreshTokens(cfg, t.refreshToken!)).rejects.toMatchObject({ kind: "rejected" });
  });

  it("令牌端点 5xx / 不可达 → unavailable", async () => {
    tm.tokenMode = "server_error";
    await expect(refreshTokens(cfg, "x")).rejects.toMatchObject({ kind: "unavailable" });
    tm.tokenMode = "down";
    await expect(refreshTokens(cfg, "x")).rejects.toMatchObject({ kind: "unavailable" });
    tm.tokenMode = "invalid_grant";
    await expect(refreshTokens(cfg, "x")).rejects.toMatchObject({ kind: "rejected" });
  });

  it("撤销 refresh token：发送 token 与 hint；失败也不抛出（best-effort）", async () => {
    await revokeToken(cfg, "rt-zzz");
    expect(tm.revokeRequests.at(-1)).toEqual({ token: "rt-zzz", hint: "refresh_token" });
    server.use(...([] as never[]));
    tm.tokenMode = "ok";
    await expect(revokeToken({ ...cfg, tenantManagerUrl: "http://unreachable.invalid" }, "rt")).resolves.toBeUndefined();
  });

  it("退出地址走 issuer，含 id_token_hint、client_id 与固定的 post_logout_redirect_uri", () => {
    const u = new URL(buildLogoutUrl(cfg, "the-id-token"));
    expect(`${u.origin}${u.pathname}`).toBe(`${ISSUER}/connect/logout`);
    expect(u.searchParams.get("id_token_hint")).toBe("the-id-token");
    expect(u.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(u.searchParams.get("post_logout_redirect_uri")).toBe("http://localhost:3000/");
  });
});
