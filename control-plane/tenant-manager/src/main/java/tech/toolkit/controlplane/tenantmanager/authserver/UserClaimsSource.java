package tech.toolkit.controlplane.tenantmanager.authserver;

import java.util.List;
import java.util.UUID;

/**
 * Supplies the user-specific claims placed in access tokens. Implemented by the role package;
 * authserver only depends on this port, never on role.
 */
public interface UserClaimsSource {

  List<String> platformRoles(UUID userId);
}
