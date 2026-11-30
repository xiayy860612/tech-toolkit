import { Card, CardContent } from "@/components/ui/card";
import { SampleBadge } from "./sample-badge";

const STATS = [
  { label: "注册应用", value: "12" },
  { label: "用户总数", value: "1,248" },
  { label: "活跃会话", value: "214" },
  { label: "24 小时登录失败", value: "17" },
];

/** 指标卡片网格：auto-fit 弹性列，不写死宽度 */
export function StatCards() {
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
      {STATS.map((s) => (
        <Card key={s.label} className="min-w-0">
          <CardContent className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted">{s.label}</p>
              <SampleBadge />
            </div>
            <p className="text-3xl font-semibold">{s.value}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
