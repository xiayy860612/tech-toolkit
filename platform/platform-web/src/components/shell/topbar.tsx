"use client";
import { Bell, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "./current-user";

export interface TopbarUser {
  displayName?: string;
  username?: string;
  initial?: string;
}

/** 顶栏：搜索框、通知、头像 + 用户名（用户菜单与退出在后续故事补） */
export function Topbar({ user }: { user: TopbarUser | null }) {
  const name = user?.displayName || user?.username || "";
  const initial = user?.initial || Array.from(name)[0]?.toUpperCase() || "?";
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
        <div className="flex items-center gap-2">
          <span
            data-testid="avatar"
            className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white"
          >
            {initial}
          </span>
          {name && <span className="text-sm font-medium">{name}</span>}
        </div>
      </div>
    </header>
  );
}

/** 接入 /api/me 的顶栏 */
export function ConnectedTopbar() {
  const { state } = useCurrentUser();
  return <Topbar user={state.status === "ready" ? state.user : null} />;
}
