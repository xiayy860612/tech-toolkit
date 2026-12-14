package tech.toolkit.controlplane.tenantmanager.membership;

import java.time.Instant;
import java.util.UUID;

/** A user's membership in a tenant, with just enough user detail to show in a list. */
public record Member(UUID userId, String username, String displayName, Instant joinedAt) {}
