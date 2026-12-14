"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

/** 读取数据失败（服务暂不可用等）：显示中文提示并允许重试 */
export function LoadError({ message }: { message: string }) {
  const router = useRouter();
  return (
    <div role="alert" className="space-y-4 rounded-[var(--radius)] bg-[var(--color-danger-bg)] p-6 text-[var(--color-danger-text)]">
      <p className="text-sm font-medium">{message}</p>
      <Button variant="outline" size="sm" onClick={() => router.refresh()}>
        重试
      </Button>
    </div>
  );
}
