package tech.toolkit.controlplane.tenantmanager.config;

import java.util.Set;
import java.util.UUID;
import tech.toolkit.controlplane.tenantmanager.role.Permission;
import tech.toolkit.controlplane.tenantmanager.role.PlatformRole;

/** The authenticated API caller, rebuilt from the database on every request. */
public record PlatformPrincipal(
    UUID id,
    String username,
    String displayName,
    Set<PlatformRole> roles,
    Set<Permission> permissions) {}
