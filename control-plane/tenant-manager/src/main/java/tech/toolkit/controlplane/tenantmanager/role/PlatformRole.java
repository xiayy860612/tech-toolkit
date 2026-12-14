package tech.toolkit.controlplane.tenantmanager.role;

import java.util.Collection;
import java.util.EnumSet;
import java.util.Set;

/** The three fixed platform roles and the permissions each grants. */
public enum PlatformRole {
  PLATFORM_ADMIN(EnumSet.allOf(Permission.class)),
  PLATFORM_OPERATOR(
      EnumSet.of(
          Permission.USER_READ,
          Permission.TENANT_READ,
          Permission.TENANT_WRITE,
          Permission.MEMBER_WRITE)),
  PLATFORM_AUDITOR(EnumSet.of(Permission.USER_READ, Permission.TENANT_READ));

  private final Set<Permission> permissions;

  PlatformRole(Set<Permission> permissions) {
    this.permissions = permissions;
  }

  public Set<Permission> permissions() {
    return EnumSet.copyOf(permissions);
  }

  /** The union of what the given roles grant. */
  public static Set<Permission> permissionsOf(Collection<PlatformRole> roles) {
    EnumSet<Permission> result = EnumSet.noneOf(Permission.class);
    roles.forEach(role -> result.addAll(role.permissions));
    return result;
  }
}
