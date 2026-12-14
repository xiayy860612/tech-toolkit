package tech.toolkit.controlplane.tenantmanager.tenant;

/** Partial update; only the name can change (the slug is immutable). {@code null} = unchanged. */
public record UpdateTenant(String name) {}
