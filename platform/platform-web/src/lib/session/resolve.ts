import "server-only";
import { logAudit } from "@/lib/audit";
import { getMe, type Me } from "@/lib/service-client";

export type Resolved =
  | { status: "none" } // 没有会话 cookie
  | { status: "expired" } // service 判会话无效（不存在、空闲/绝对期已过、续期被拒、已被销毁）
  | { status: "ok"; me: Me }
  | { status: "unavailable" }; // service 暂时不可用：会话保留，不踢人

/**
 * 受保护页面与 /api/me 的统一入口：向 service 校验会话并取当前用户。
 * 空闲/绝对期、令牌续期都在 service 内完成（FR-026），web 只看 200 / 401 / 其他。
 */
export async function resolveSession(id: string | undefined | null, opts: { requestId?: string } = {}): Promise<Resolved> {
  if (!id) return { status: "none" };
  const r = await getMe(id);
  if (r.status === "ok") return { status: "ok", me: r.me };
  if (r.status === "unauthenticated") {
    logAudit({ event: "session_expired", reason: "service_rejected", requestId: opts.requestId });
    return { status: "expired" };
  }
  return { status: "unavailable" };
}
