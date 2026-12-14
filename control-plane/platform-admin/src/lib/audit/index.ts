import "server-only";

export type AuditEvent = "login_success" | "login_failure" | "logout" | "session_expired";

export interface AuditInput {
  event: AuditEvent;
  sub?: string;
  reason?: string;
  requestId?: string;
}

/**
 * 写结构化审计日志。只输出白名单字段 event/sub/reason/ts/requestId；
 * 调用方多传的任何字段（密码、令牌、授权码、state、nonce 等）一律丢弃（FR-021）。
 */
export function logAudit(input: AuditInput): void {
  const { event, sub, reason, requestId } = input;
  const record = { event, sub, reason, ts: new Date().toISOString(), requestId };
  console.info(JSON.stringify(record));
}

/** 取请求 id：沿用上游 x-request-id，否则生成 */
export function requestIdOf(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}
