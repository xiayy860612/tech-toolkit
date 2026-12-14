package tech.toolkit.controlplane.tenantmanager.api;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import tech.toolkit.controlplane.tenantmanager.membership.Member;
import tech.toolkit.controlplane.tenantmanager.tenant.Tenant;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantStatus;

/** Wire shapes of the tenant and member endpoints, as in contracts/tenant-manager-api.yaml. */
public final class TenantDtos {

  private TenantDtos() {}

  public record TenantView(
      UUID id, String slug, String name, TenantStatus status, Instant createdAt) {

    static TenantView of(Tenant tenant) {
      return new TenantView(
          tenant.getId(),
          tenant.getSlug(),
          tenant.getName(),
          tenant.getStatus(),
          tenant.getCreatedAt());
    }
  }

  public record TenantPage(List<TenantView> items, int page, int size, long total) {}

  public record MemberView(UUID userId, String username, String displayName, Instant joinedAt) {

    static MemberView of(Member member) {
      return new MemberView(
          member.userId(), member.username(), member.displayName(), member.joinedAt());
    }
  }

  public record MemberPage(List<MemberView> items, int page, int size, long total) {}

  public record CreateTenantRequest(String slug, String name) {}

  public record UpdateTenantRequest(String name) {}

  public record TenantStatusRequest(TenantStatus status) {}

  public record AddMemberRequest(UUID userId) {}
}
