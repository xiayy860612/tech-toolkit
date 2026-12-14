import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { CurrentUserProvider } from "@/components/shell/current-user";
import type { Me, Permission } from "@/lib/permissions";
import type { components } from "@/lib/service-client/types.generated";

export const ALL_PERMISSIONS: Permission[] = ["USER_READ", "USER_WRITE", "ROLE_ASSIGN", "TENANT_READ", "TENANT_WRITE", "MEMBER_WRITE"];

export const makeMe = (permissions: Permission[] = ALL_PERMISSIONS): Me => ({
  id: "11111111-1111-4111-8111-111111111111",
  username: "admin",
  displayName: "Admin User",
  platformRoles: ["PLATFORM_ADMIN"],
  permissions,
});

export const user = (over: Partial<components["schemas"]["User"]> = {}): components["schemas"]["User"] => ({
  id: "22222222-2222-4222-8222-222222222222",
  username: "alice",
  email: "alice@example.com",
  displayName: "Alice",
  status: "ACTIVE",
  platformRoles: ["PLATFORM_OPERATOR"],
  createdAt: "2026-01-02T03:04:05Z",
  ...over,
});

export const tenant = (over: Partial<components["schemas"]["Tenant"]> = {}): components["schemas"]["Tenant"] => ({
  id: "33333333-3333-4333-8333-333333333333",
  slug: "acme",
  name: "Acme Corp",
  status: "ACTIVE",
  createdAt: "2026-02-03T00:00:00Z",
  ...over,
});

export const member = (over: Partial<components["schemas"]["Member"]> = {}): components["schemas"]["Member"] => ({
  userId: "22222222-2222-4222-8222-222222222222",
  username: "alice",
  displayName: "Alice",
  joinedAt: "2026-03-04T00:00:00Z",
  ...over,
});

/** 在 CurrentUserProvider 内渲染（权限可指定） */
export function renderAs(ui: ReactElement, permissions: Permission[] = ALL_PERMISSIONS) {
  return render(<CurrentUserProvider user={makeMe(permissions)}>{ui}</CurrentUserProvider>);
}
