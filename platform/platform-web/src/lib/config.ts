import "server-only";
import { z } from "zod";

const url = z.url().transform((v) => v.replace(/\/+$/, ""));

/** web 不持有任何 OIDC 配置（FR-022），也不管理会话时长（空闲/绝对期由 platform-service 执行，FR-026） */
const schema = z.object({
  PLATFORM_BASE_URL: url.default("http://localhost:3000"),
  PLATFORM_SERVICE_URL: url.default("http://localhost:8080"),
});

export interface PlatformConfig {
  baseUrl: string;
  serviceUrl: string;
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
    baseUrl: e.PLATFORM_BASE_URL,
    serviceUrl: e.PLATFORM_SERVICE_URL,
    cookieSecure: e.PLATFORM_BASE_URL.startsWith("https://"),
  };
}

let cached: PlatformConfig | undefined;

/** 首次使用时读取 process.env（不在模块加载时执行，避免 build 期需要 secret） */
export function getConfig(): PlatformConfig {
  cached ??= loadConfig(process.env);
  return cached;
}
