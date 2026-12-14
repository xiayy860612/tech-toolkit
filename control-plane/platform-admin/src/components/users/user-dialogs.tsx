"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormDialog } from "@/components/common/form-dialog";
import { mutate } from "@/lib/mutate";
import { PLATFORM_ROLES, ROLE_LABELS, type PlatformRole } from "@/lib/permissions";
import type { components } from "@/lib/service-client/types.generated";

type User = components["schemas"]["User"];

const USERNAME_PATTERN = "[A-Za-z0-9._\\-]{3,64}";
const text = (d: FormData, k: string) => String(d.get(k) ?? "").trim();
const roles = (d: FormData) => d.getAll("roles") as PlatformRole[];

function RoleChecklist({ selected = [] }: { selected?: PlatformRole[] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">平台角色</legend>
      {PLATFORM_ROLES.map((r) => (
        <label key={r} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="roles" value={r} defaultChecked={selected.includes(r)} className="size-4" />
          {ROLE_LABELS[r]}（{r}）
        </label>
      ))}
    </fieldset>
  );
}

/** 创建用户；仅具备 ROLE_ASSIGN 时才显示角色勾选 */
export function CreateUserDialog({ canAssignRoles }: { canAssignRoles: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>创建用户</Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="创建用户"
        description="新用户用用户名或邮箱 + 此处设置的初始密码登录。"
        submitLabel="创建"
        onSubmit={(d) =>
          mutate("POST", "/api/users", {
            username: text(d, "username"),
            email: text(d, "email"),
            displayName: text(d, "displayName"),
            password: String(d.get("password") ?? ""),
            ...(canAssignRoles ? { platformRoles: roles(d) } : {}),
          })
        }
      >
        <Field id="cu-username" label="用户名" hint="3–64 位字母、数字、点、下划线或连字符，不得包含 @">
          <Input id="cu-username" name="username" required pattern={USERNAME_PATTERN} autoComplete="off" />
        </Field>
        <Field id="cu-email" label="邮箱">
          <Input id="cu-email" name="email" type="email" required autoComplete="off" />
        </Field>
        <Field id="cu-name" label="显示名">
          <Input id="cu-name" name="displayName" required maxLength={100} />
        </Field>
        <Field id="cu-password" label="初始密码" hint="至少 12 个字符，不超过 72 字节">
          <Input id="cu-password" name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" />
        </Field>
        {canAssignRoles && <RoleChecklist />}
      </FormDialog>
    </>
  );
}

export function EditUserDialog({ user, open, onOpenChange }: { user: User; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`编辑资料：${user.username}`}
      submitLabel="保存"
      onSubmit={(d) => mutate("PATCH", `/api/users/${user.id}`, { username: text(d, "username"), email: text(d, "email"), displayName: text(d, "displayName") })}
    >
      <Field id="eu-username" label="用户名">
        <Input id="eu-username" name="username" defaultValue={user.username} required pattern={USERNAME_PATTERN} />
      </Field>
      <Field id="eu-email" label="邮箱">
        <Input id="eu-email" name="email" type="email" defaultValue={user.email} required />
      </Field>
      <Field id="eu-name" label="显示名">
        <Input id="eu-name" name="displayName" defaultValue={user.displayName} required maxLength={100} />
      </Field>
    </FormDialog>
  );
}

export function ResetPasswordDialog({ user, open, onOpenChange }: { user: User; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`重置密码：${user.username}`}
      description="重置后该用户的全部登录授权会被撤销，需用新密码重新登录。"
      submitLabel="重置密码"
      destructive
      onSubmit={(d) => mutate("PUT", `/api/users/${user.id}/password`, { password: String(d.get("password") ?? "") })}
    >
      <Field id="rp-password" label="新密码" hint="至少 12 个字符，不超过 72 字节">
        <Input id="rp-password" name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" />
      </Field>
    </FormDialog>
  );
}

export function RolesDialog({ user, open, onOpenChange }: { user: User; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`平台角色：${user.username}`}
      description="整体设置该用户的平台角色；系统至少保留一个启用的平台管理员。"
      submitLabel="保存"
      onSubmit={(d) => mutate("PUT", `/api/users/${user.id}/platform-roles`, { roles: roles(d) })}
    >
      <RoleChecklist selected={user.platformRoles} />
    </FormDialog>
  );
}

export function UserStatusDialog({ user, open, onOpenChange }: { user: User; open: boolean; onOpenChange: (o: boolean) => void }) {
  const disabling = user.status === "ACTIVE";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${disabling ? "停用" : "启用"}用户：${user.username}`}
      description={disabling ? "停用后该用户无法登录，且其全部登录授权会被立即撤销。" : "启用后该用户可重新登录。"}
      submitLabel={disabling ? "确认停用" : "确认启用"}
      destructive={disabling}
      onSubmit={() => mutate("PUT", `/api/users/${user.id}/status`, { status: disabling ? "DISABLED" : "ACTIVE" })}
    />
  );
}
