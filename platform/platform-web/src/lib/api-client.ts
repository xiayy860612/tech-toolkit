/** 浏览器侧 fetch 封装：统一识别 401（登录已过期），通知订阅者（见 SessionExpiredDialog） */
type Listener = () => void;
const listeners = new Set<Listener>();

export function onSessionExpired(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(input, { ...init, cache: "no-store" });
  if (res.status === 401) listeners.forEach((l) => l());
  return res;
}
