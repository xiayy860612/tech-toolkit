"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import type { MutateResult } from "@/lib/mutate";

export interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  /** 危险操作（停用、移除）使用红色确认按钮 */
  destructive?: boolean;
  /** 返回写操作结果；表单字段为非受控，内容随对话框关闭卸载而自动重置 */
  onSubmit: (data: FormData) => Promise<MutateResult<unknown>>;
  children?: ReactNode;
}

/** 通用表单/确认对话框：提交中禁用按钮；失败在框内以 role=alert 显示可读提示；成功关闭并刷新服务端数据 */
export function FormDialog({ open, onOpenChange, title, description, submitLabel, destructive, onSubmit, children }: FormDialogProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const result = await onSubmit(new FormData(e.currentTarget));
    setPending(false);
    if (result.ok) {
      onOpenChange(false);
      router.refresh();
    } else {
      setError(result.message);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description ?? "填写后提交，操作会立即生效。"}</DialogDescription>
        <form onSubmit={submit} className="mt-4 space-y-4">
          {children}
          {error && (
            <p role="alert" className="rounded-md bg-[var(--color-danger-bg)] px-3 py-2 text-sm text-[var(--color-danger-text)]">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              取消
            </Button>
            <Button type="submit" disabled={pending} className={destructive ? "bg-[#c62828] hover:bg-[#a31f1f]" : undefined}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** 表单字段：label 与控件显式关联 */
export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
