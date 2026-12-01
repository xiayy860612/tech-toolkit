import "server-only";
import type { PlatformConfig } from "@/lib/config";

export const SESSION_COOKIE = "platform_sid";

/**
 * 会话 cookie：值就是 platform-service 的不透明会话 id。HttpOnly + SameSite=Lax；HTTPS 部署加 Secure（FR-011）。
 * 不设 maxAge（浏览器会话 cookie）：会话的空闲/绝对期由 service 执行，过期后 service 回 401。
 */
export function sessionCookieOptions(config: PlatformConfig) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: config.cookieSecure,
    path: "/",
  };
}
