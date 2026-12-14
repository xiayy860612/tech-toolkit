/** RFC 9457 problem+json 的前端视图（不含令牌与内部细节） */
export interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  /** BFF 自身错误码（csrf_failed、session_expired 等） */
  code?: string;
}

/**
 * 把 problem 映射为可读的中文提示。tenant-manager 的 400/404/409 的 detail 本身就是面向用户的中文业务提示
 * （如「用户名已被使用」），直接采用；其余状态用固定文案，避免泄露内部细节。
 */
export function problemMessage(status: number, problem?: Problem | null): string {
  if (status === 401) return "登录已过期，请重新登录";
  if (status === 403) return "你没有执行此操作的权限";
  if (status >= 500) return "服务暂时不可用，请稍后重试";
  const detail = problem?.detail?.trim();
  if (status === 404) return detail || "对象不存在或已被删除";
  if (status === 409) return detail || "操作与现有数据冲突，请刷新后重试";
  if (status === 400) return detail || "输入不合法，请检查后重试";
  return "操作失败，请重试";
}
