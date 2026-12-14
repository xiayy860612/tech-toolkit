package tech.toolkit.controlplane.tenantmanager.role;

import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tech.toolkit.controlplane.tenantmanager.authserver.UserClaimsSource;

/** Puts the user's current platform roles into access tokens (for display; the API re-checks). */
@Component
class RoleClaimsSource implements UserClaimsSource {

  private final RoleService roles;

  RoleClaimsSource(RoleService roles) {
    this.roles = roles;
  }

  @Override
  public List<String> platformRoles(UUID userId) {
    return roles.rolesOf(userId).stream().map(Enum::name).sorted().toList();
  }
}
