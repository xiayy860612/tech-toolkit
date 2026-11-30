"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppWindow, LayoutDashboard, ScrollText, Settings, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

const GROUPS: { heading: string; items: NavItem[] }[] = [
  { heading: "概览", items: [{ label: "仪表盘", href: "/", icon: LayoutDashboard }] },
  {
    heading: "身份与访问",
    items: [
      { label: "用户", href: "/users", icon: Users },
      { label: "应用", href: "/apps", icon: AppWindow },
      { label: "角色", href: "/roles", icon: ShieldCheck },
    ],
  },
  {
    heading: "运维",
    items: [
      { label: "审计日志", href: "/audit", icon: ScrollText },
      { label: "系统设置", href: "/settings", icon: Settings },
    ],
  },
];

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

/** 深色侧边栏，固定 248px（桌面形态）；窄屏适配见 AGENTS.md 指南 */
export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="flex w-[var(--sidebar-width)] shrink-0 flex-col bg-sidebar text-[var(--color-sidebar-text)]">
      <div className="px-6 py-5 text-lg font-semibold text-white">平台管理</div>
      <nav aria-label="主导航" className="flex-1 px-3 pb-6">
        {GROUPS.map((group) => (
          <div key={group.heading} className="mb-5">
            <p className="px-3 pb-2 text-xs tracking-wide text-[var(--color-sidebar-heading)]">{group.heading}</p>
            <ul className="space-y-1">
              {group.items.map(({ label, href, icon: Icon }) => {
                const active = isActive(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-white/10",
                        active && "bg-primary text-white hover:bg-primary",
                      )}
                    >
                      <Icon aria-hidden className="size-4" />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
