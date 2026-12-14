import "server-only";
import { getConfig } from "@/lib/config";
import { OidcError, refreshTokens, type TokenSet } from "@/lib/oidc/client";
import { getSessionStore, type Session } from "./store";

export type SessionResult =
  | { status: "ok"; session: Session }
  | { status: "none" } // 没有会话 cookie
  | { status: "expired" } // 会话不存在/已过期，或续期被拒（已销毁）
  | { status: "unavailable" }; // 令牌端点暂不可用且 access token 已过期：保留会话，不踢人

/** access token 剩余不足该时长即续期 */
const REFRESH_SKEW_MS = 30_000;

const g = globalThis as unknown as { __paRefresh?: Map<string, Promise<boolean | "unavailable">> };
const inflight = () => (g.__paRefresh ??= new Map());

export function createSession(tokens: TokenSet & { idToken?: string }, sub: string): string {
  return getSessionStore().create({
    sub,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    idToken: tokens.idToken ?? "",
    accessExpiresAt: Date.now() + tokens.expiresIn * 1000,
  });
}

/** 销毁会话并返回被销毁的内容（退出时据此撤销 refresh token、构造 id_token_hint） */
export function destroySession(id: string | undefined): Session | undefined {
  if (!id) return undefined;
  const store = getSessionStore();
  const s = store.get(id);
  store.destroy(id);
  return s;
}

/**
 * 续期（单飞）：同一会话并发请求共享一次刷新；refresh token 轮换，旧的用后即失效，
 * 所以必须保存返回的新值。true = 成功；false = 被拒（会话已销毁）；"unavailable" = 暂时失败。
 */
function refresh(sessionId: string, refreshToken: string | undefined): Promise<boolean | "unavailable"> {
  const running = inflight().get(sessionId);
  if (running) return running;
  const p = (async () => {
    if (!refreshToken) {
      getSessionStore().destroy(sessionId);
      return false;
    }
    try {
      const t = await refreshTokens(getConfig(), refreshToken);
      getSessionStore().update(sessionId, {
        accessToken: t.accessToken,
        refreshToken: t.refreshToken ?? refreshToken,
        accessExpiresAt: Date.now() + t.expiresIn * 1000,
      });
      return true;
    } catch (e) {
      if (e instanceof OidcError && e.kind === "rejected") {
        getSessionStore().destroy(sessionId);
        return false;
      }
      return "unavailable" as const;
    }
  })().finally(() => inflight().delete(sessionId));
  inflight().set(sessionId, p);
  return p;
}

/** 取有效会话（含必要的透明续期）。令牌留在服务端，调用方只在服务端使用 */
export async function getSession(id: string | undefined, opts: { forceRefresh?: boolean } = {}): Promise<SessionResult> {
  if (!id) return { status: "none" };
  const store = getSessionStore();
  const s = store.get(id);
  if (!s) return { status: "expired" };
  const remaining = s.accessExpiresAt - Date.now();
  if (!opts.forceRefresh && remaining > REFRESH_SKEW_MS) return { status: "ok", session: s };

  const outcome = await refresh(id, s.refreshToken);
  if (outcome === false) return { status: "expired" };
  const current = store.get(id);
  if (!current) return { status: "expired" };
  if (outcome === "unavailable" && current.accessExpiresAt <= Date.now()) return { status: "unavailable" };
  return { status: "ok", session: current };
}
