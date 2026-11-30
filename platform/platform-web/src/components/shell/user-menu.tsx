"use client";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LogoutDialog } from "./logout-dialog";

export interface MenuUser {
  displayName?: string;
  username?: string;
  initial?: string;
}

/** 头像菜单：个人资料、退出登录（退出前先确认） */
export function UserMenu({ user }: { user: MenuUser | null }) {
  const [logoutOpen, setLogoutOpen] = useState(false);
  const name = user?.displayName || user?.username || "";
  const initial = user?.initial || Array.from(name)[0]?.toUpperCase() || "?";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-page">
          <span
            data-testid="avatar"
            className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white"
          >
            {initial}
          </span>
          {name && <span className="text-sm font-medium">{name}</span>}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="min-h-11">个人资料</DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" onSelect={() => setLogoutOpen(true)}>
            退出登录
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} />
    </>
  );
}
