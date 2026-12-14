package tech.toolkit.controlplane.tenantmanager.identity;

import java.util.UUID;

/**
 * Published when a user's existing sessions and grants must stop working (disabled, password
 * reset). The authorization server listens and deletes the user's OAuth2 authorizations.
 */
public record UserAccessRevoked(UUID userId) {}
