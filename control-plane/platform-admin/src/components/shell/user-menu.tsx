"use client";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useCurrentUser } from "./current-user";
import { LogoutDialog } from "./logout-dialog";

/** 头像菜单：退出登录（退出前先确认） */
export function UserMenu() {
  const me = useCurrentUser();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const name = me.displayName || me.username;
  const initial = Array.from(name)[0]?.toUpperCase() || "?";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-page">
          <span data-testid="avatar" className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">
            {initial}
          </span>
          <span className="text-sm font-medium">{name}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="min-h-11" onSelect={() => setLogoutOpen(true)}>
            退出登录
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} />
    </>
  );
}
