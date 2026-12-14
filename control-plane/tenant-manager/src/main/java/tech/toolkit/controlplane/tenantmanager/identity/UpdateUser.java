package tech.toolkit.controlplane.tenantmanager.identity;

/** Partial update: a {@code null} field is left unchanged. */
public record UpdateUser(String username, String email, String displayName) {}
