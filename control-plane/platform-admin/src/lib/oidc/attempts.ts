import "server-only";
import type { AdminConfig } from "@/lib/config";
import { randomToken } from "./pkce";

export const LOGIN_ATTEMPT_COOKIE = "pa_login";
const TTL_MS = 10 * 60 * 1000;

/** 一次登录尝试：state、nonce、PKCE verifier 只存服务端，浏览器只持有不透明 id */
export interface LoginAttempt {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  createdAt: number;
}

export class AttemptStore {
  private readonly items = new Map<string, LoginAttempt>();
  constructor(private readonly now: () => number = Date.now) {}

  put(attempt: Omit<LoginAttempt, "createdAt">): string {
    this.sweep();
    const id = randomToken();
    this.items.set(id, { ...attempt, createdAt: this.now() });
    return id;
  }

  /** 取出即删除（一次性）；过期视为不存在 */
  take(id: string | undefined): LoginAttempt | undefined {
    if (!id) return undefined;
    const a = this.items.get(id);
    this.items.delete(id);
    return a && this.now() - a.createdAt <= TTL_MS ? a : undefined;
  }

  private sweep() {
    const t = this.now();
    for (const [id, a] of this.items) if (t - a.createdAt > TTL_MS) this.items.delete(id);
  }
}

const g = globalThis as unknown as { __paAttempts?: AttemptStore };
/** 进程内单例（挂在 globalThis，避免各 Route Handler 打包出多份实例） */
export function getAttemptStore(): AttemptStore {
  g.__paAttempts ??= new AttemptStore();
  return g.__paAttempts;
}

export function loginAttemptCookieOptions(config: AdminConfig) {
  return { httpOnly: true, sameSite: "lax" as const, secure: config.cookieSecure, path: "/", maxAge: TTL_MS / 1000 };
}
