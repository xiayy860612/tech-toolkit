import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { PlatformConfig } from "@/lib/config";

export const LOGIN_ATTEMPT_COOKIE = "platform_login";
export const LOGIN_ATTEMPT_TTL_MS = 10 * 60_000;

/** 用户被引导到 Keycloak 期间的一次性状态（data-model.md） */
export interface LoginAttempt {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  createdAt: string;
}

const key = (secret: string) => createHash("sha256").update(`platform-login-attempt:${secret}`).digest();

/** AES-256-GCM 封装：cookie 里的 codeVerifier 不以明文出现，也无法被篡改 */
export function sealAttempt(attempt: LoginAttempt, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(attempt), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64url");
}

/** 解封并校验；缺失、篡改、密钥不符、超过 10 分钟都返回 null */
export function openAttempt(value: string | undefined, secret: string, now = Date.now()): LoginAttempt | null {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, "base64url");
    if (raw.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const json = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const attempt = JSON.parse(json) as LoginAttempt;
    return now - Date.parse(attempt.createdAt) > LOGIN_ATTEMPT_TTL_MS ? null : attempt;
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
