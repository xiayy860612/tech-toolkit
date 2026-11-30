import "server-only";
import { MemorySessionStore } from "./memory-store";

/** 登录会话（令牌只存在服务端，见 data-model.md） */
export interface PlatformSession {
  id: string;
  sub: string;
  createdAt: string;
  lastAccessedAt: string;
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken?: string;
  idToken?: string;
}

export type NewSession = Omit<PlatformSession, "id">;

/** 会话存储的窄接口：将来换 Redis 等只改实现（R4） */
export interface SessionStore {
  /** 新建会话并生成不透明随机 id（每次登录都是新 id，防会话固定） */
  create(data: NewSession): Promise<PlatformSession>;
  get(id: string): Promise<PlatformSession | null>;
  update(id: string, patch: Partial<NewSession>): Promise<PlatformSession | null>;
  destroy(id: string): Promise<void>;
}

const KEY = Symbol.for("platform-web.session-store");

/** 进程级单例（挂在 globalThis，避免各路由 bundle / HMR 各持一份） */
export function getSessionStore(): SessionStore {
  const g = globalThis as unknown as Record<symbol, SessionStore | undefined>;
  return (g[KEY] ??= new MemorySessionStore());
}
