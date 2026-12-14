import Link from "next/link";
import { StatusBadge } from "@/components/common/status-badge";
import { TableContainer } from "@/components/layout/table-container";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { components } from "@/lib/service-client/types.generated";
import { fmtDate } from "@/components/users/users-table";
import { TenantActions } from "./tenant-actions";

type Tenant = components["schemas"]["Tenant"];

export function TenantsTable({ tenants }: { tenants: Tenant[] }) {
  return (
    <TableContainer>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>名称</TableHead>
            <TableHead>Slug</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>创建时间</TableHead>
            <TableHead>操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tenants.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted">
                没有符合条件的租户
              </TableCell>
            </TableRow>
          )}
          {tenants.map((t) => (
            <TableRow key={t.id}>
              <TableCell>
                <Link href={`/tenants/${t.id}`} className="font-medium text-primary hover:underline">
                  {t.name}
                </Link>
              </TableCell>
              <TableCell>{t.slug}</TableCell>
              <TableCell>
                <StatusBadge status={t.status} />
              </TableCell>
              <TableCell>{fmtDate(t.createdAt)}</TableCell>
              <TableCell>
                <TenantActions tenant={t} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
