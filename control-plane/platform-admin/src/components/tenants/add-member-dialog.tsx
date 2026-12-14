"use client";
import { useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/common/form-dialog";
import { apiFetch } from "@/lib/api-client";
import { mutate } from "@/lib/mutate";
import type { components } from "@/lib/service-client/types.generated";

type User = components["schemas"]["User"];

/**
 * 添加成员：先按关键字搜索启用中的用户（/api/users?q=&status=ACTIVE），再单选一个。
 * 业务规则（重复成员、已停用租户/用户）由服务端以 409 返回并在框内显示。
 */
export function AddMemberDialog({ tenantId }: { tenantId: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<User[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setQuery("");
      setResults(null);
      setSelected(null);
      setSearchError(null);
    }
  }

  async function search() {
    setSearchError(null);
    setSelected(null);
    try {
      const res = await apiFetch(`/api/users?${new URLSearchParams({ q: query.trim(), status: "ACTIVE", size: "10" })}`);
      if (!res.ok) throw new Error("search failed");
      setResults(((await res.json()) as { items: User[] }).items);
    } catch {
      setResults(null);
      setSearchError("搜索失败，请重试");
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault(); // 回车用于搜索，不提交表单
      void search();
    }
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}>添加成员</Button>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        title="添加成员"
        description="搜索并选择一个启用中的用户加入该租户。"
        submitLabel="添加"
        onSubmit={async () => (selected ? mutate("POST", `/api/tenants/${tenantId}/members`, { userId: selected }) : { ok: false, status: 0, message: "请先选择一个用户" })}
      >
        <div className="space-y-1.5">
          <label htmlFor="am-query" className="text-sm font-medium">
            搜索用户
          </label>
          <div className="flex gap-2">
            <Input id="am-query" type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} placeholder="用户名、邮箱或显示名" />
            <Button type="button" variant="outline" onClick={search}>
              搜索
            </Button>
          </div>
        </div>
        {searchError && (
          <p role="alert" className="text-sm text-[var(--color-danger-text)]">
            {searchError}
          </p>
        )}
        {results && (
          <fieldset className="max-h-56 space-y-1 overflow-y-auto">
            <legend className="text-sm font-medium">选择用户</legend>
            {results.length === 0 && <p className="text-sm text-muted">没有匹配的启用用户</p>}
            {results.map((u) => (
              <label key={u.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-page">
                <input type="radio" name="userId" value={u.id} checked={selected === u.id} onChange={() => setSelected(u.id)} />
                <span className="font-medium">{u.username}</span>
                <span className="text-muted">
                  {u.displayName} · {u.email}
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </FormDialog>
    </>
  );
}
