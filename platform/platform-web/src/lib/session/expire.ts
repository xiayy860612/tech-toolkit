import "server-only";
import { logAudit } from "@/lib/audit";
import { getSessionStore, type PlatformSession } from "./store";

export type ExpireReason = "idle" | "absolute" | "refresh_rejected" | "service_rejected";

/** 会话失效的唯一出口：销毁会话并记录 session_expired（不含令牌） */
export async function expireSession(session: PlatformSession, reason: ExpireReason, requestId?: string): Promise<void> {
  await getSessionStore().destroy(session.id);
  logAudit({ event: "session_expired", sub: session.sub, reason, requestId });
}
