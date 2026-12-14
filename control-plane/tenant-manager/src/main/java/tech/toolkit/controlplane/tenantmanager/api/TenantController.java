package tech.toolkit.controlplane.tenantmanager.api;

import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.toolkit.controlplane.tenantmanager.api.TenantDtos.AddMemberRequest;
import tech.toolkit.controlplane.tenantmanager.api.TenantDtos.CreateTenantRequest;
import tech.toolkit.controlplane.tenantmanager.api.TenantDtos.MemberPage;
import tech.toolkit.controlplane.tenantmanager.api.TenantDtos.MemberView;
import tech.toolkit.controlplane.tenantmanager.api.TenantDtos.TenantPage;
import tech.toolkit.controlplane.tenantmanager.api.TenantDtos.TenantStatusRequest;
import tech.toolkit.controlplane.tenantmanager.api.TenantDtos.TenantView;
import tech.toolkit.controlplane.tenantmanager.api.TenantDtos.UpdateTenantRequest;
import tech.toolkit.controlplane.tenantmanager.audit.AuditLog;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;
import tech.toolkit.controlplane.tenantmanager.common.Paging;
import tech.toolkit.controlplane.tenantmanager.config.PlatformPrincipal;
import tech.toolkit.controlplane.tenantmanager.membership.Member;
import tech.toolkit.controlplane.tenantmanager.membership.MembershipService;
import tech.toolkit.controlplane.tenantmanager.tenant.CreateTenant;
import tech.toolkit.controlplane.tenantmanager.tenant.Tenant;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantService;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantStatus;
import tech.toolkit.controlplane.tenantmanager.tenant.UpdateTenant;

@RestController
@RequestMapping("/api/v1")
class TenantController {

  private final TenantService tenants;
  private final MembershipService memberships;
  private final AuditLog audit;

  TenantController(TenantService tenants, MembershipService memberships, AuditLog audit) {
    this.tenants = tenants;
    this.memberships = memberships;
    this.audit = audit;
  }

  @GetMapping("/tenants")
  @PreAuthorize("hasAuthority('TENANT_READ')")
  TenantPage list(
      @RequestParam(required = false) String q,
      @RequestParam(required = false) TenantStatus status,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    Page<Tenant> result =
        tenants.list(
            q,
            status,
            Paging.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by("id"))));
    return new TenantPage(
        result.getContent().stream().map(TenantView::of).toList(),
        page,
        size,
        result.getTotalElements());
  }

  @PostMapping("/tenants")
  @PreAuthorize("hasAuthority('TENANT_WRITE')")
  ResponseEntity<TenantView> create(
      @RequestBody CreateTenantRequest request, @AuthenticationPrincipal PlatformPrincipal actor) {
    TenantView created =
        TenantView.of(tenants.create(new CreateTenant(request.slug(), request.name())));
    audit.record(actor.id(), "TENANT_CREATED", created.id());
    return ResponseEntity.created(URI.create("/api/v1/tenants/" + created.id())).body(created);
  }

  @GetMapping("/tenants/{tenantId}")
  @PreAuthorize("hasAuthority('TENANT_READ')")
  TenantView get(@PathVariable UUID tenantId) {
    return TenantView.of(tenants.get(tenantId));
  }

  @PatchMapping("/tenants/{tenantId}")
  @PreAuthorize("hasAuthority('TENANT_WRITE')")
  TenantView update(
      @PathVariable UUID tenantId,
      @RequestBody UpdateTenantRequest request,
      @AuthenticationPrincipal PlatformPrincipal actor) {
    TenantView updated = TenantView.of(tenants.update(tenantId, new UpdateTenant(request.name())));
    audit.record(actor.id(), "TENANT_UPDATED", tenantId);
    return updated;
  }

  @PutMapping("/tenants/{tenantId}/status")
  @PreAuthorize("hasAuthority('TENANT_WRITE')")
  TenantView setStatus(
      @PathVariable UUID tenantId,
      @RequestBody TenantStatusRequest request,
      @AuthenticationPrincipal PlatformPrincipal actor) {
    TenantView changed = TenantView.of(tenants.setStatus(tenantId, request.status()));
    audit.record(
        actor.id(),
        changed.status() == TenantStatus.SUSPENDED ? "TENANT_SUSPENDED" : "TENANT_ACTIVATED",
        tenantId);
    return changed;
  }

  @GetMapping("/tenants/{tenantId}/members")
  @PreAuthorize("hasAuthority('TENANT_READ')")
  MemberPage members(
      @PathVariable UUID tenantId,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    Page<Member> result = memberships.list(tenantId, Paging.of(page, size, Sort.unsorted()));
    return new MemberPage(
        result.getContent().stream().map(MemberView::of).toList(),
        page,
        size,
        result.getTotalElements());
  }

  @PostMapping("/tenants/{tenantId}/members")
  @PreAuthorize("hasAuthority('MEMBER_WRITE')")
  ResponseEntity<MemberView> addMember(
      @PathVariable UUID tenantId,
      @RequestBody AddMemberRequest request,
      @AuthenticationPrincipal PlatformPrincipal actor) {
    if (request.userId() == null) {
      throw new InvalidRequestException("缺少字段：userId");
    }
    MemberView added = MemberView.of(memberships.add(tenantId, request.userId()));
    audit.record(actor.id(), "MEMBER_ADDED", tenantId, added.userId());
    return ResponseEntity.created(
            URI.create("/api/v1/tenants/" + tenantId + "/members/" + added.userId()))
        .body(added);
  }

  @DeleteMapping("/tenants/{tenantId}/members/{userId}")
  @PreAuthorize("hasAuthority('MEMBER_WRITE')")
  ResponseEntity<Void> removeMember(
      @PathVariable UUID tenantId,
      @PathVariable UUID userId,
      @AuthenticationPrincipal PlatformPrincipal actor) {
    memberships.remove(tenantId, userId);
    audit.record(actor.id(), "MEMBER_REMOVED", tenantId, userId);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/users/{userId}/tenants")
  @PreAuthorize("hasAuthority('TENANT_READ')")
  List<TenantView> tenantsOfUser(@PathVariable UUID userId) {
    return memberships.tenantsOf(userId).stream().map(TenantView::of).toList();
  }
}
