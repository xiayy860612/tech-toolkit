import { getConfig } from "@/lib/config";
import { buildAuthorizationUrl, exchangeCode } from "@/lib/oidc/client";
import { challengeS256, randomToken } from "@/lib/oidc/pkce";
import { createSession } from "@/lib/session/manager";
import { SESSION_COOKIE } from "@/lib/session/cookie";
import type { createTenantManagerStub } from "./msw/tenant-manager";

type Stub = Awaited<ReturnType<typeof createTenantManagerStub>>;

/** 走一遍真实的授权码换令牌并建立服务端会话，返回会话 id（测试用） */
export async function loginSession(tm: Stub, ttl = 300): Promise<string> {
  const verifier = randomToken();
  const nonce = randomToken();
  const url = buildAuthorizationUrl(getConfig(), { state: "s", nonce, challenge: challengeS256(verifier) });
  const prev = tm.ttl;
  tm.ttl = ttl;
  const tokens = await exchangeCode(getConfig(), { code: tm.authorize(url), verifier });
  tm.ttl = prev;
  return createSession(tokens, tm.loginSub);
}

export const cookieHeader = (c: Record<string, string>) =>
  Object.entries(c)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");

export const sessionCookie = (sid: string) => cookieHeader({ [SESSION_COOKIE]: sid });
