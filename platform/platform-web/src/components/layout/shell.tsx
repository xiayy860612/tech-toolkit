import type { ReactNode } from "react";

/** 外壳根：侧栏 + 主列。主列 flex-1 且 min-w-0，内容过宽时不会撑破页面（窄屏适配的接入点：这里加抽屉与汉堡按钮） */
export function Shell({ sidebar, topbar, children }: { sidebar: ReactNode; topbar: ReactNode; children: ReactNode }) {
  return (
    <div data-testid="shell-root" className="flex min-h-screen">
      {sidebar}
      <div data-testid="shell-main" className="flex min-w-0 flex-1 flex-col">
        {topbar}
        <main className="flex-1 px-8 py-6">{children}</main>
      </div>
    </div>
  );
}
