import "server-only";
import type { PlatformConfig } from "@/lib/config";
import { sanitizeReturnTo } from "@/lib/security/return-to";

export const LOGIN_ATTEMPT_COOKIE = "platform_login";
export const LOGIN_ATTEMPT_TTL_MS = 10 * 60_000;

/**
 * 用户被引导到 IdP 期间的一次性状态（data-model.md）。state/nonce/PKCE 在 platform-service 内，
 * 已被加密进 `attempt`（不透明字符串），web 只保存并在回调时原样回传，自己没有密钥、也不解密。
 */
export interface LoginAttempt {
  attempt: string;
  returnTo: string;
  createdAt: string;
}

/** 编码为 cookie 值（base64url JSON）；cookie 为 HttpOnly，returnTo 读取时会再次校验 */
export function sealAttempt(attempt: LoginAttempt): string {
  return Buffer.from(JSON.stringify(attempt), "utf8").toString("base64url");
}

/** 解析并校验；缺失、结构不符、超过 10 分钟都返回 null。returnTo 总是重新过一遍 sanitizeReturnTo */
export function openAttempt(value: string | undefined, now = Date.now()): LoginAttempt | null {
  if (!value) return null;
  try {
    const raw: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof raw !== "object" || raw === null) return null;
    const { attempt, returnTo, createdAt } = raw as Record<string, unknown>;
    if (typeof attempt !== "string" || !attempt || typeof createdAt !== "string") return null;
    const created = Date.parse(createdAt);
    if (Number.isNaN(created) || now - created > LOGIN_ATTEMPT_TTL_MS) return null;
    return { attempt, returnTo: sanitizeReturnTo(typeof returnTo === "string" ? returnTo : null), createdAt };
  } catch {
    return null;
  }
}

/** 临时 cookie：HttpOnly，≤10 分钟，仅在 /auth 下发送 */
export function loginAttemptCookieOptions(config: PlatformConfig) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: config.cookieSecure,
    path: "/auth",
    maxAge: LOGIN_ATTEMPT_TTL_MS / 1000,
  };
}
