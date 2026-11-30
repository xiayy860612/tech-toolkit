import "server-only";

/** returnTo 只接受以单个 `/` 开头的站内相对路径，其余回落 `/`（防开放重定向，R6） */
export function sanitizeReturnTo(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/";
  // 控制字符（含 tab/换行）会被浏览器剥离，可能把 `/\t/x` 变成 `//x`
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";
  return value;
}
