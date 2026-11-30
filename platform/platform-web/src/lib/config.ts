import "server-only";
import { z } from "zod";

const UNITS: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** 解析 `30m` / `8h` 形式的时长（毫秒）；非法或非正数返回 null */
export function parseDuration(value: string): number | null {
  const m = /^(\d+)([smhd])$/.exec(value.trim());
  if (!m) return null;
  const ms = Number(m[1]) * UNITS[m[2]];
  return ms > 0 ? ms : null;
}

const duration = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((v, ctx) => {
      const ms = parseDuration(v);
      if (ms === null) {
        ctx.addIssue({ code: "custom", message: `非法时长 "${v}"，应形如 30m、8h` });
        return z.NEVER;
      }
      return ms;
    });

const url = z.url().transform((v) => v.replace(/\/+$/, ""));

const schema = z.object({
  PLATFORM_OIDC_ISSUER_URI: url,
  PLATFORM_OIDC_CLIENT_ID: z.string().min(1).default("s2u2m-platform"),
  PLATFORM_OIDC_CLIENT_SECRET: z.string().trim().min(1, "PLATFORM_OIDC_CLIENT_SECRET 必填"),
  PLATFORM_BASE_URL: url.default("http://localhost:3000"),
  PLATFORM_SERVICE_URL: url.default("http://localhost:8080"),
  PLATFORM_SESSION_IDLE: duration("30m"),
  PLATFORM_SESSION_ABSOLUTE: duration("8h"),
});

export interface PlatformConfig {
  oidc: { issuerUri: string; clientId: string; clientSecret: string };
  baseUrl: string;
  serviceUrl: string;
  sessionIdleMs: number;
  sessionAbsoluteMs: number;
  /** BASE_URL 为 https 时，cookie 带 Secure */
  cookieSecure: boolean;
}

export function loadConfig(env: Record<string, string | undefined>): PlatformConfig {
  const r = schema.safeParse(env);
  if (!r.success) {
    const detail = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`platform-web 配置无效：${detail}`);
  }
  const e = r.data;
  return {
    oidc: {
      issuerUri: e.PLATFORM_OIDC_ISSUER_URI,
      clientId: e.PLATFORM_OIDC_CLIENT_ID,
      clientSecret: e.PLATFORM_OIDC_CLIENT_SECRET,
    },
    baseUrl: e.PLATFORM_BASE_URL,
    serviceUrl: e.PLATFORM_SERVICE_URL,
    sessionIdleMs: e.PLATFORM_SESSION_IDLE,
    sessionAbsoluteMs: e.PLATFORM_SESSION_ABSOLUTE,
    cookieSecure: e.PLATFORM_BASE_URL.startsWith("https://"),
  };
}

let cached: PlatformConfig | undefined;

/** 首次使用时读取 process.env（不在模块加载时执行，避免 build 期需要 secret） */
export function getConfig(): PlatformConfig {
  cached ??= loadConfig(process.env);
  return cached;
}
