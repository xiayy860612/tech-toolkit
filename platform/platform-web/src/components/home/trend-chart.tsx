import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SampleBadge } from "./sample-badge";

const DATA = [
  { day: "周一", value: 320 },
  { day: "周二", value: 410 },
  { day: "周三", value: 380 },
  { day: "周四", value: 450 },
  { day: "周五", value: 520 },
  { day: "周六", value: 290 },
  { day: "周日", value: 340 },
];

const W = 560;
const H = 220;
const PAD = { top: 16, bottom: 28, left: 8, right: 8 };

/** 近 7 日登录次数柱状图（SVG，随容器宽度缩放） */
export function TrendChart() {
  const max = Math.max(...DATA.map((d) => d.value));
  const slot = (W - PAD.left - PAD.right) / DATA.length;
  const barW = slot * 0.5;
  const plotH = H - PAD.top - PAD.bottom;
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>近 7 日登录次数</CardTitle>
        <SampleBadge />
      </CardHeader>
      <CardContent>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="近 7 日登录次数柱状图（示例数据）" className="h-auto w-full">
          {DATA.map((d, i) => {
            const h = (d.value / max) * plotH;
            const x = PAD.left + i * slot + (slot - barW) / 2;
            return (
              <g key={d.day}>
                <rect x={x} y={PAD.top + plotH - h} width={barW} height={h} rx={4} fill="var(--color-primary)">
                  <title>{`${d.day}：${d.value} 次`}</title>
                </rect>
                <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize={12} fill="var(--color-text-muted)">
                  {d.day}
                </text>
              </g>
            );
          })}
        </svg>
      </CardContent>
    </Card>
  );
}
