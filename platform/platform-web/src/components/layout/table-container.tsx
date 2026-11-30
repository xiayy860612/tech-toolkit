import type { ReactNode } from "react";

/** 表格容器：溢出时在容器内横向滚动，而不撑破页面 */
export function TableContainer({ children }: { children: ReactNode }) {
  return (
    <div data-testid="table-container" className="w-full overflow-x-auto">
      {children}
    </div>
  );
}
