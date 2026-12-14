"use client";
import { useState } from "react";
import Link from "next/link";
import { FormDialog } from "@/components/common/form-dialog";
import { useCan } from "@/components/shell/current-user";
import { TableContainer } from "@/components/layout/table-container";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { mutate } from "@/lib/mutate";
import type { components } from "@/lib/service-client/types.generated";
import { AddMemberDialog } from "./add-member-dialog";

type Member = components["schemas"]["Member"];

/** 成员表：移除与添加需要 MEMBER_WRITE（添加还需 USER_READ 以搜索用户）；成员关系没有租户角色 */
export function MembersPanel({ tenantId, members }: { tenantId: string; members: Member[] }) {
  const canWrite = useCan("MEMBER_WRITE");
  const canSearch = useCan("USER_READ");
  const [removing, setRemoving] = useState<Member | null>(null);
  return (
    <section aria-labelledby="members-heading" className="space-y-4 rounded-[var(--radius)] border border-border bg-surface p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="members-heading" className="text-lg font-semibold">
          成员
        </h2>
        {canWrite && canSearch && <AddMemberDialog tenantId={tenantId} />}
      </div>
      <TableContainer>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>用户名</TableHead>
              <TableHead>显示名</TableHead>
              <TableHead>加入时间</TableHead>
              {canWrite && <TableHead>操作</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.length === 0 && (
              <TableRow>
                <TableCell colSpan={canWrite ? 4 : 3} className="py-8 text-center text-muted">
                  该租户还没有成员
                </TableCell>
              </TableRow>
            )}
            {members.map((m) => (
              <TableRow key={m.userId}>
                <TableCell>
                  <Link href={`/users/${m.userId}`} className="font-medium text-primary hover:underline">
                    {m.username}
                  </Link>
                </TableCell>
                <TableCell>{m.displayName}</TableCell>
                <TableCell>{m.joinedAt.slice(0, 10)}</TableCell>
                {canWrite && (
                  <TableCell>
                    <Button variant="outline" size="sm" aria-label={`移除 ${m.username}`} onClick={() => setRemoving(m)}>
                      移除
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {removing && (
        <FormDialog
          open
          onOpenChange={(o) => !o && setRemoving(null)}
          title={`移除成员：${removing.username}`}
          description="移除后该用户不再属于此租户，不影响其账号本身。"
          submitLabel="确认移除"
          destructive
          onSubmit={() => mutate("DELETE", `/api/tenants/${tenantId}/members/${removing.userId}`)}
        />
      )}
    </section>
  );
}
