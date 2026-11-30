import "server-only";
import { getConfig } from "@/lib/config";
import { ensureFreshToken } from "@/lib/oidc/refresh";
import { expireSession, type ExpireReason } from "./expire";
import { getSessionStore, type PlatformSession } from "./store";

export type Resolved =
  | { status: "none" }
  | { status: "expired"; reason: ExpireReason }
  | { status: "ok"; session: PlatformSession }
  | { status: "unavailable"; session: PlatformSession }; // Keycloak 暂不可达，无法续期，会话保留

/**
 * 受保护页面与 /api/* 的统一入口：
 * 1) 绝对期（创建起 8h）与空闲期（距上次活动 30m）检查；2) 记为活动（重置 lastAccessedAt，不改 createdAt）；
 * 3) 访问令牌将过期则续期。`now` 可注入，便于测试。
 */
export async function resolveSession(
  id: string | undefined | null,
  opts: { now?: number; requestId?: string } = {},
): Promise<Resolved> {
  if (!id) return { status: "none" };
  const store = getSessionStore();
  const session = await store.get(id);
  if (!session) return { status: "none" };

  const now = opts.now ?? Date.now();
  const { sessionAbsoluteMs, sessionIdleMs } = getConfig();
  const reason: ExpireReason | null =
    now - Date.parse(session.createdAt) >= sessionAbsoluteMs
      ? "absolute"
      : now - Date.parse(session.lastAccessedAt) >= sessionIdleMs
        ? "idle"
        : null;
  if (reason) {
    await expireSession(session, reason, opts.requestId);
    return { status: "expired", reason };
  }

  const touched = (await store.update(id, { lastAccessedAt: new Date(now).toISOString() })) ?? session;
  const fresh = await ensureFreshToken(touched, now);
  if (fresh.status === "ok") return { status: "ok", session: fresh.session };
  if (fresh.status === "rejected") return { status: "expired", reason: "refresh_rejected" };
  return { status: "unavailable", session: touched };
}
