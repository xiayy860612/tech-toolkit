import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="space-y-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">页面不存在</h1>
      <p className="text-muted">你访问的页面或对象不存在，或已被删除。</p>
      <Link href="/" className={buttonVariants()}>
        返回首页
      </Link>
    </div>
  );
}
