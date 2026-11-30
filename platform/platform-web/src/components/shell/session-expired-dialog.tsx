"use client";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { onSessionExpired } from "@/lib/api-client";

/** 页面内 API 返回 401 时弹出；不可忽略，只提供"重新登录"入口，不显示技术细节 */
export function SessionExpiredDialog() {
  const [open, setOpen] = useState(false);
  const linkRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => onSessionExpired(() => setOpen(true)), []);

  const returnTo = typeof window === "undefined" ? "/" : `${window.location.pathname}${window.location.search}`;
  return (
    <Dialog open={open}>
      <DialogContent
        role="alertdialog"
        className="max-w-[400px]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          linkRef.current?.focus();
        }}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogTitle>登录已过期，请重新登录</DialogTitle>
        <DialogDescription>为了账号安全，请重新登录后继续操作。</DialogDescription>
        <div className="mt-6 flex justify-end">
          {/* /auth/login 是 Route Handler，必须整页跳转 */}
          <a
            ref={linkRef}
            href={`/auth/login?returnTo=${encodeURIComponent(returnTo)}`} className={buttonVariants({ className: "h-11" })}>
            重新登录
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
