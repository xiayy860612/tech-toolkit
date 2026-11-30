import "server-only";

/**
 * 同源校验（R6）：Origin 若存在必须等于本应用 origin；Sec-Fetch-Site 若存在必须为 same-origin；
 * 两者都缺时拒绝（浏览器的 POST 至少会带其一）。
 */
export function isSameOrigin(request: Request, baseUrl: string): boolean {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (origin === null && site === null) return false;
  if (origin !== null && origin !== new URL(baseUrl).origin) return false;
  if (site !== null && site !== "same-origin") return false;
  return true;
}
