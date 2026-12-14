import "server-only";
import { z } from "zod";

const url = z.url().transform((v) => v.replace(/\/+$/, ""));
const seconds = (def: number) => z.coerce.number().int().positive().default(def);

/**
 * platform-admin 自身是 tenant-manager 的 OIDC 机密客户端：client secret 只存在于服务端环境变量，
 * 绝不进入浏览器包（security:check 会校验）。
 */
const schema = z.object({
  PLATFORM_ADMIN_BASE_URL: url.default("http://localhost:3000"),
  /** BFF 访问 tenant-manager 的地址（令牌端点、JWKS、API）；容器内应为内网地址 */
  TENANT_MANAGER_URL: url.default("http://localhost:8081"),
  /** 对外 issuer：浏览器跳转授权/退出端点的前缀，亦是 id_token 的 iss；缺省等于 TENANT_MANAGER_URL */
  TENANT_MANAGER_ISSUER_URI: url.optional(),
  TENANT_MANAGER_CLIENT_ID: z.string().min(1).default("platform-admin"),
  TENANT_MANAGER_CLIENT_SECRET: z.string().min(1),
  PLATFORM_ADMIN_SESSION_IDLE_SECONDS: seconds(1800),
  PLATFORM_ADMIN_SESSION_ABSOLUTE_SECONDS: seconds(28800),
});

export interface AdminConfig {
  baseUrl: string;
  tenantManagerUrl: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  sessionIdleMs: number;
  sessionAbsoluteMs: number;
  /** BASE_URL 为 https 时，cookie 带 Secure */
  cookieSecure: boolean;
}

export function loadConfig(env: Record<string, string | undefined>): AdminConfig {
  const r = schema.safeParse(env);
  if (!r.success) {
    // 只列出字段名与原因，不回显值（可能含 secret）
    const detail = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`platform-admin 配置无效：${detail}`);
  }
  const e = r.data;
  return {
    baseUrl: e.PLATFORM_ADMIN_BASE_URL,
    tenantManagerUrl: e.TENANT_MANAGER_URL,
    issuer: e.TENANT_MANAGER_ISSUER_URI ?? e.TENANT_MANAGER_URL,
    clientId: e.TENANT_MANAGER_CLIENT_ID,
    clientSecret: e.TENANT_MANAGER_CLIENT_SECRET,
    sessionIdleMs: e.PLATFORM_ADMIN_SESSION_IDLE_SECONDS * 1000,
    sessionAbsoluteMs: e.PLATFORM_ADMIN_SESSION_ABSOLUTE_SECONDS * 1000,
    cookieSecure: e.PLATFORM_ADMIN_BASE_URL.startsWith("https://"),
  };
}

let cached: AdminConfig | undefined;

/** 首次使用时读取 process.env（不在模块加载时执行，避免 build 期需要 secret） */
export function getConfig(): AdminConfig {
  cached ??= loadConfig(process.env);
  return cached;
}
