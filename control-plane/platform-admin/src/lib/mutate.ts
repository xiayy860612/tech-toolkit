import { apiFetch } from "@/lib/api-client";
import { problemMessage, type Problem } from "@/lib/problem-message";

export type MutateResult<T> = { ok: true; data: T | undefined } | { ok: false; status: number; message: string };

/**
 * 浏览器侧写操作：调用同源 /api/* 代理（令牌只在服务端）。带自定义头配合同源校验防 CSRF；
 * 失败时把 problem+json 映射为可读的中文提示；401 会通过 apiFetch 触发「登录已过期」对话框。
 */
export async function mutate<T = unknown>(method: "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown): Promise<MutateResult<T>> {
  let res: Response;
  try {
    res = await apiFetch(url, {
      method,
      headers: { "x-requested-with": "platform-admin", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, message: "网络异常，请检查网络后重试" };
  }
  const text = await res.text();
  if (res.ok) return { ok: true, data: text ? (JSON.parse(text) as T) : undefined };
  let problem: Problem | null = null;
  try {
    problem = JSON.parse(text) as Problem;
  } catch {
    /* 非 JSON 错误体 */
  }
  return { ok: false, status: res.status, message: problemMessage(res.status, problem) };
}
