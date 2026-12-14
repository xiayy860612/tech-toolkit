import Link from "next/link";
import { StatusBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableContainer } from "@/components/layout/table-container";
import { ROLE_LABELS } from "@/lib/permissions";
import type { components } from "@/lib/service-client/types.generated";
import { UserActions } from "./user-actions";

type User = components["schemas"]["User"];

export const fmtDate = (iso: string) => iso.slice(0, 10);

export function UsersTable({ users }: { users: User[] }) {
  return (
    <TableContainer>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>用户名</TableHead>
            <TableHead>显示名</TableHead>
            <TableHead>邮箱</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>平台角色</TableHead>
            <TableHead>创建时间</TableHead>
            <TableHead>操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="py-8 text-center text-muted">
                没有符合条件的用户
              </TableCell>
            </TableRow>
          )}
          {users.map((u) => (
            <TableRow key={u.id}>
              <TableCell>
                <Link href={`/users/${u.id}`} className="font-medium text-primary hover:underline">
                  {u.username}
                </Link>
              </TableCell>
              <TableCell>{u.displayName}</TableCell>
              <TableCell>{u.email}</TableCell>
              <TableCell>
                <StatusBadge status={u.status} />
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  {u.platformRoles.length === 0 ? <span className="text-muted">—</span> : u.platformRoles.map((r) => <Badge key={r}>{ROLE_LABELS[r]}</Badge>)}
                </div>
              </TableCell>
              <TableCell>{fmtDate(u.createdAt)}</TableCell>
              <TableCell>
                <UserActions user={u} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
