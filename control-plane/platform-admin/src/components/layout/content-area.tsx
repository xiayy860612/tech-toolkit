import type { ReactNode } from "react";

/** 内容区：max-width（令牌 1280px）+ 水平居中，不写死整页宽度 */
export function ContentArea({ children }: { children: ReactNode }) {
  return (
    <div data-testid="content-area" className="mx-auto w-full max-w-[var(--content-max-width)]">
      {children}
    </div>
  );
}
