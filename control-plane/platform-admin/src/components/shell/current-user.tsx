"use client";
import { createContext, useContext, type ReactNode } from "react";
import { can, type Me, type Permission } from "@/lib/permissions";

const CurrentUserContext = createContext<Me | null>(null);

/** 当前登录用户由服务端在渲染时取好并传入（令牌留在服务端，浏览器只拿到用户资料与权限） */
export function CurrentUserProvider({ user, children }: { user: Me; children: ReactNode }) {
  return <CurrentUserContext.Provider value={user}>{children}</CurrentUserContext.Provider>;
}

export function useCurrentUser(): Me {
  const ctx = useContext(CurrentUserContext);
  if (!ctx) throw new Error("useCurrentUser 必须在 CurrentUserProvider 内使用");
  return ctx;
}

/** 界面提示用的权限判断（服务端始终以数据库为准做真正的鉴权） */
export function useCan(permission: Permission): boolean {
  return can(useCurrentUser(), permission);
}
