import Link from "next/link";
import { FilePlus2, ScrollText, UserPlus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

const ACTIONS = [
  { label: "新建用户", href: "/users/new", icon: UserPlus },
  { label: "注册应用", href: "/apps/new", icon: FilePlus2 },
  { label: "查看审计日志", href: "/audit", icon: ScrollText },
];

export function QuickActions() {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>快捷操作</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {ACTIONS.map(({ label, href, icon: Icon }) => (
          <Link key={href} href={href} className={buttonVariants({ variant: "outline", className: "justify-start" })}>
            <Icon aria-hidden className="size-4" />
            {label}
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
