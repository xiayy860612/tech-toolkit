import "server-only";
import { getConfig } from "@/lib/config";
import { randomToken } from "@/lib/oidc/pkce";

/** 服务端会话：令牌（access/refresh/id）只存在这里，从不下发浏览器 */
export interface Session {
  id: string;
  sub: string;
  accessToken: string;
  refreshToken?: string;
  idToken: string;
  /** access token 到期时刻（epoch ms） */
  accessExpiresAt: number;
  createdAt: number;
  lastSeenAt: number;
}

export type NewSession = Pick<Session, "sub" | "accessToken" | "refreshToken" | "idToken" | "accessExpiresAt">;

export interface SessionStoreOptions {
  idleMs: number;
  absoluteMs: number;
  now?: () => number;
}

/** 进程内会话存储（单实例，重启后需重新登录）。换共享存储只需替换本类 */
export class MemorySessionStore {
  private readonly items = new Map<string, Session>();
  private readonly now: () => number;
  constructor(private readonly opts: SessionStoreOptions) {
    this.now = opts.now ?? Date.now;
  }

  create(data: NewSession): string {
    this.sweep();
    const id = randomToken();
    const t = this.now();
    this.items.set(id, { id, ...data, createdAt: t, lastSeenAt: t });
    return id;
  }

  /** 取会话并续期空闲计时；已过空闲期/绝对期则删除并返回 undefined */
  get(id: string | undefined): Session | undefined {
    if (!id) return undefined;
    const s = this.items.get(id);
    if (!s) return undefined;
    const t = this.now();
    if (t - s.lastSeenAt > this.opts.idleMs || t - s.createdAt > this.opts.absoluteMs) {
      this.items.delete(id);
      return undefined;
    }
    s.lastSeenAt = t;
    return s;
  }

  update(id: string, patch: Partial<Omit<Session, "id" | "createdAt">>): void {
    const s = this.items.get(id);
    if (s) Object.assign(s, patch);
  }

  destroy(id: string): void {
    this.items.delete(id);
  }

  size(): number {
    return this.items.size;
  }

  private sweep() {
    const t = this.now();
    for (const [id, s] of this.items) {
      if (t - s.lastSeenAt > this.opts.idleMs || t - s.createdAt > this.opts.absoluteMs) this.items.delete(id);
    }
  }
}

const g = globalThis as unknown as { __paSessions?: MemorySessionStore };
/** 进程内单例（挂在 globalThis，避免页面与 Route Handler 打包出多份实例） */
export function getSessionStore(): MemorySessionStore {
  const c = getConfig();
  g.__paSessions ??= new MemorySessionStore({ idleMs: c.sessionIdleMs, absoluteMs: c.sessionAbsoluteMs });
  return g.__paSessions;
}
