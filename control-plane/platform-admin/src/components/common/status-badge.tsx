import { Badge } from "@/components/ui/badge";

const LABELS: Record<string, { text: string; variant: "success" | "danger" | "warning" }> = {
  ACTIVE: { text: "启用", variant: "success" },
  DISABLED: { text: "已停用", variant: "danger" },
  SUSPENDED: { text: "已停用", variant: "warning" },
};

/** 状态标签：文字表达状态（不只依赖颜色） */
export function StatusBadge({ status }: { status: string }) {
  const s = LABELS[status] ?? { text: status, variant: "success" as const };
  return <Badge variant={s.variant}>{s.text}</Badge>;
}
