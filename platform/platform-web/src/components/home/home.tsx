"use client";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/components/shell/current-user";
import { QuickActions } from "./quick-actions";
import { RecentEvents } from "./recent-events";
import { StatCards } from "./stat-cards";
import { TrendChart } from "./trend-chart";

export function Home() {
  const { state, retry } = useCurrentUser();

  if (state.status === "unavailable") {
    return (
      <div role="alert" className="rounded-[var(--radius)] border border-border bg-surface p-6">
        <p className="font-medium">服务暂不可用，请稍后重试</p>
        <Button className="mt-4" onClick={retry}>
          重试
        </Button>
      </div>
    );
  }

  const name = state.status === "ready" ? state.user.displayName : "";
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{name ? `欢迎回来，${name}` : "欢迎回来"}</h1>
      <p className="rounded-md bg-[var(--color-warning-bg)] px-4 py-2 text-sm text-[var(--color-warning-text)]">
        以下统计、趋势与事件均为示例数据，尚未接入真实统计。
      </p>
      <StatCards />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        <TrendChart />
        <QuickActions />
      </div>
      <RecentEvents />
    </div>
  );
}
