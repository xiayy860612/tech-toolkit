import type { ReactNode } from "react";

/** 卡片网格：每列至少 220px，按可用宽度自动折行（窄屏自然变单列） */
export function CardGrid({ children }: { children: ReactNode }) {
  return (
    <div data-testid="card-grid" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
      {children}
    </div>
  );
}
