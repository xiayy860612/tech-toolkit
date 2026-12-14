"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormDialog } from "@/components/common/form-dialog";
import { mutate } from "@/lib/mutate";
import type { components } from "@/lib/service-client/types.generated";

type Tenant = components["schemas"]["Tenant"];

type DialogProps = { tenant: Tenant; open: boolean; onOpenChange: (o: boolean) => void };

export function CreateTenantDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>创建租户</Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="创建租户"
        description="slug 是租户的唯一标识，创建后不可修改。"
        submitLabel="创建"
        onSubmit={(d) => mutate("POST", "/api/tenants", { slug: String(d.get("slug") ?? "").trim(), name: String(d.get("name") ?? "").trim() })}
      >
        <Field id="ct-slug" label="Slug" hint="小写字母、数字和连字符，长度 2–63，以字母或数字开头">
          <Input id="ct-slug" name="slug" required pattern="[a-z0-9][a-z0-9\-]{1,62}" autoComplete="off" />
        </Field>
        <Field id="ct-name" label="租户名称">
          <Input id="ct-name" name="name" required maxLength={100} />
        </Field>
      </FormDialog>
    </>
  );
}

export function EditTenantDialog({ tenant, open, onOpenChange }: DialogProps) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`编辑租户：${tenant.slug}`}
      description="只能修改名称，slug 不可更改。"
      submitLabel="保存"
      onSubmit={(d) => mutate("PATCH", `/api/tenants/${tenant.id}`, { name: String(d.get("name") ?? "").trim() })}
    >
      <Field id="et-name" label="租户名称">
        <Input id="et-name" name="name" defaultValue={tenant.name} required maxLength={100} />
      </Field>
    </FormDialog>
  );
}

export function TenantStatusDialog({ tenant, open, onOpenChange }: DialogProps) {
  const suspending = tenant.status === "ACTIVE";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${suspending ? "停用" : "启用"}租户：${tenant.slug}`}
      description={suspending ? "停用后不能再向该租户添加成员，已有成员关系保留。" : "启用后恢复为正常租户。"}
      submitLabel={suspending ? "确认停用" : "确认启用"}
      destructive={suspending}
      onSubmit={() => mutate("PUT", `/api/tenants/${tenant.id}/status`, { status: suspending ? "SUSPENDED" : "ACTIVE" })}
    />
  );
}
