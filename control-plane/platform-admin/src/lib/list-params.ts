export const PAGE_SIZE = 20;

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export interface ListQuery {
  q: string;
  status: string;
  page: number;
}

/** 解析列表页 searchParams：status 只接受给定枚举，page 为非负整数，其余回落默认值 */
export function parseListQuery(raw: Raw, statuses: readonly string[], pageKey = "page"): ListQuery {
  const q = (first(raw.q) ?? "").trim().slice(0, 100);
  const s = first(raw.status) ?? "";
  const p = Number(first(raw[pageKey]));
  return { q, status: statuses.includes(s) ? s : "", page: Number.isInteger(p) && p >= 0 ? p : 0 };
}

/** 构造保留当前过滤条件的列表链接（page 为 0 时省略） */
export function listHref(base: string, query: Partial<ListQuery>, page: number, pageKey = "page"): string {
  const qs = new URLSearchParams();
  if (query.q) qs.set("q", query.q);
  if (query.status) qs.set("status", query.status);
  if (page > 0) qs.set(pageKey, String(page));
  const s = qs.toString();
  return s ? `${base}?${s}` : base;
}
