import "server-only";
import type { PlatformConfig } from "@/lib/config";

export const SESSION_COOKIE = "platform_sid";

/** 会话 cookie：HttpOnly + SameSite=Lax；HTTPS 部署加 Secure（FR-011） */
export function sessionCookieOptions(config: PlatformConfig) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: config.cookieSecure,
    path: "/",
    maxAge: Math.floor(config.sessionAbsoluteMs / 1000),
  };
}
