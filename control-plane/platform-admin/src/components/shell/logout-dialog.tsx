"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";

const FAILED = "退出失败，请重试";

/** 退出确认框：确认后 POST /auth/logout（同源 + 自定义头），成功整页跳转到 tenant-manager 的退出端点；失败留在框内并允许重试 */
export function LogoutDialog({
  open,
  onOpenChange,
  navigate = (url: string) => window.location.assign(url),
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navigate?: (url: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function confirm() {
    setPending(true);
    setFailed(false);
    try {
      const res = await fetch("/auth/logout", { method: "POST", headers: { "X-Requested-With": "platform-admin" } });
      const body = res.ok ? ((await res.json()) as { redirectUrl?: string }) : null;
      if (!body?.redirectUrl) throw new Error("logout failed");
      navigate(body.redirectUrl);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[400px]">
        <DialogTitle>退出登录?</DialogTitle>
        <DialogDescription>退出后将同时结束本控制台与登录服务的会话，再次进入需要重新登录。</DialogDescription>
        {failed && (
          <p role="alert" className="mt-4 rounded-md bg-[var(--color-danger-bg)] px-3 py-2 text-sm text-[var(--color-danger-text)]">
            {FAILED}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" className="h-11 min-w-20" onClick={() => onOpenChange(false)} disabled={pending}>
            取消
          </Button>
          <Button className="h-11 min-w-24 bg-[#c62828] hover:bg-[#a31f1f]" onClick={confirm} disabled={pending}>
            确认退出
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
