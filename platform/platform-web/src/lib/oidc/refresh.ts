import "server-only";
import * as oidc from "openid-client";
import { expireSession } from "@/lib/session/expire";
import { getSessionStore, type PlatformSession } from "@/lib/session/store";
import { refreshTokens } from "./client";

/** 访问令牌剩余不足此时长即续期（R5） */
export const REFRESH_SKEW_MS = 30_000;

export type EnsureResult =
  | { status: "ok"; session: PlatformSession }
  | { status: "rejected" } // 续期被拒，会话已销毁
  | { status: "unavailable" }; // Keycloak 暂不可达，会话保留

const KEY = Symbol.for("platform-web.refresh-inflight");
const inflight = () => {
  const g = globalThis as unknown as Record<symbol, Map<string, Promise<EnsureResult>> | undefined>;
  return (g[KEY] ??= new Map());
};

async function refresh(session: PlatformSession, now: number): Promise<EnsureResult> {
  if (!session.refreshToken) {
    await expireSession(session, "refresh_rejected");
    return { status: "rejected" };
  }
  try {
    const t = await refreshTokens(session.refreshToken);
    const updated = await getSessionStore().update(session.id, {
      accessToken: t.accessToken,
      accessTokenExpiresAt: new Date(now + t.expiresInSeconds * 1000).toISOString(),
      refreshToken: t.refreshToken ?? session.refreshToken,
      idToken: t.idToken ?? session.idToken,
    });
    return updated ? { status: "ok", session: updated } : { status: "rejected" };
  } catch (err) {
    if (err instanceof oidc.ResponseBodyError && err.error === "invalid_grant") {
      await expireSession(session, "refresh_rejected");
      return { status: "rejected" };
    }
    return { status: "unavailable" }; // 网络错误 / 5xx / 其他：不踢人，下次再试
  }
}

/** 确保访问令牌足够新；同一会话同时只有一次进行中的续期，其余等待其结果 */
export function ensureFreshToken(session: PlatformSession, now = Date.now()): Promise<EnsureResult> {
  if (Date.parse(session.accessTokenExpiresAt) - now > REFRESH_SKEW_MS) {
    return Promise.resolve({ status: "ok", session });
  }
  const map = inflight();
  const running = map.get(session.id);
  if (running) return running;
  const p = refresh(session, now).finally(() => map.delete(session.id));
  map.set(session.id, p);
  return p;
}
