"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Users, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { useCurrentUser } from "./current-user";
import { can } from "@/lib/permissions";

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** 缺少该权限则不显示入口（界面提示；服务端仍会校验） */
  permission: Permission;
}

const ITEMS: NavItem[] = [
  { label: "用户", href: "/users", icon: Users, permission: "USER_READ" },
  { label: "租户", href: "/tenants", icon: Building2, permission: "TENANT_READ" },
];

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** 深色侧边栏，固定宽度（桌面形态） */
export function Sidebar() {
  const pathname = usePathname();
  const me = useCurrentUser();
  const items = ITEMS.filter((i) => can(me, i.permission));
  return (
    <aside className="flex w-[var(--sidebar-width)] shrink-0 flex-col bg-sidebar text-[var(--color-sidebar-text)]">
      <div className="px-6 py-5 text-lg font-semibold text-white">控制面管理</div>
      <nav aria-label="主导航" className="flex-1 px-3 pb-6">
        <ul className="space-y-1">
          {items.map(({ label, href, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-white/10", active && "bg-primary text-white hover:bg-primary")}
                >
                  <Icon aria-hidden className="size-4" />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
