"use client";
import { Bell, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "./current-user";
import { UserMenu, type MenuUser } from "./user-menu";

export type TopbarUser = MenuUser;

/** 顶栏：搜索框、通知、头像 + 用户名 */
export function Topbar({ user }: { user: TopbarUser | null }) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-4 border-b border-border bg-surface px-6">
      <div className="relative min-w-0 max-w-md flex-1">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          aria-label="搜索"
          placeholder="搜索用户、应用、事件"
          className="h-10 w-full rounded-md border border-border bg-page pr-3 pl-9 text-sm placeholder:text-muted"
        />
      </div>
      <div className="ml-auto flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="通知">
          <Bell aria-hidden className="size-5" />
        </Button>
        <UserMenu user={user} />
      </div>
    </header>
  );
}

/** 接入 /api/me 的顶栏 */
export function ConnectedTopbar() {
  const { state } = useCurrentUser();
  return <Topbar user={state.status === "ready" ? state.user : null} />;
}
