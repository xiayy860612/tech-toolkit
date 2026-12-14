import "server-only";
import type { AdminConfig } from "@/lib/config";

export const SESSION_COOKIE = "pa_sid";

/**
 * 会话 cookie：值是服务端内存会话的不透明 id（256 位随机）。HttpOnly + SameSite=Lax；HTTPS 部署加 Secure。
 * 不设 maxAge（浏览器会话 cookie）：空闲/绝对期由服务端会话存储执行。
 */
export function sessionCookieOptions(config: AdminConfig) {
  return { httpOnly: true, sameSite: "lax" as const, secure: config.cookieSecure, path: "/" };
}
