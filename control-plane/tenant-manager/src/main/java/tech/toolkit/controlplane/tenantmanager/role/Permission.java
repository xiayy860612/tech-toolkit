package tech.toolkit.controlplane.tenantmanager.role;

/** What an API caller may do. Roles are bundles of these; endpoints check permissions only. */
public enum Permission {
  USER_READ,
  USER_WRITE,
  ROLE_ASSIGN,
  TENANT_READ,
  TENANT_WRITE,
  MEMBER_WRITE
}
