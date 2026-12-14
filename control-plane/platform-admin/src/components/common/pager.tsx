import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** 分页：上一页/下一页为普通链接（可键盘操作、可复制）；hrefFor 保留当前过滤条件 */
export function Pager({ page, size, total, hrefFor }: { page: number; size: number; total: number; hrefFor: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const hasPrev = page > 0;
  const hasNext = page + 1 < pages;
  const disabled = "pointer-events-none opacity-50";
  return (
    <nav aria-label="分页" className="flex items-center justify-between gap-4 pt-4 text-sm">
      <p className="text-muted">
        共 {total} 条，第 {Math.min(page + 1, pages)} / {pages} 页
      </p>
      <div className="flex gap-2">
        {hasPrev ? (
          <Link href={hrefFor(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
            上一页
          </Link>
        ) : (
          <span aria-disabled="true" className={cn(buttonVariants({ variant: "outline", size: "sm" }), disabled)}>
            上一页
          </span>
        )}
        {hasNext ? (
          <Link href={hrefFor(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
            下一页
          </Link>
        ) : (
          <span aria-disabled="true" className={cn(buttonVariants({ variant: "outline", size: "sm" }), disabled)}>
            下一页
          </span>
        )}
      </div>
    </nav>
  );
}
