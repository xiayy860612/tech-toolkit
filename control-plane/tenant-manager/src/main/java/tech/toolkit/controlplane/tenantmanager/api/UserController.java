package tech.toolkit.controlplane.tenantmanager.api;

import java.net.URI;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.CreateUserRequest;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.PasswordRequest;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.RolesRequest;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.StatusRequest;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.UpdateUserRequest;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.UserPage;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.UserView;
import tech.toolkit.controlplane.tenantmanager.audit.AuditLog;
import tech.toolkit.controlplane.tenantmanager.config.PlatformPrincipal;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;

@RestController
@RequestMapping("/api/v1/users")
class UserController {

  private final UserAdminService admin;
  private final AuditLog audit;

  UserController(UserAdminService admin, AuditLog audit) {
    this.admin = admin;
    this.audit = audit;
  }

  @GetMapping
  @PreAuthorize("hasAuthority('USER_READ')")
  UserPage list(
      @RequestParam(required = false) String q,
      @RequestParam(required = false) UserStatus status,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return admin.list(q, status, page, size);
  }

  @PostMapping
  @PreAuthorize("hasAuthority('USER_WRITE')")
  ResponseEntity<UserView> create(
      @RequestBody CreateUserRequest request, @AuthenticationPrincipal PlatformPrincipal actor) {
    UserView created = admin.create(request);
    audit.record(actor.id(), "USER_CREATED", created.id());
    return ResponseEntity.created(URI.create("/api/v1/users/" + created.id())).body(created);
  }

  @GetMapping("/{id}")
  @PreAuthorize("hasAuthority('USER_READ')")
  UserView get(@PathVariable UUID id) {
    return admin.get(id);
  }

  @PatchMapping("/{id}")
  @PreAuthorize("hasAuthority('USER_WRITE')")
  UserView update(
      @PathVariable UUID id,
      @RequestBody UpdateUserRequest request,
      @AuthenticationPrincipal PlatformPrincipal actor) {
    UserView updated = admin.update(id, request);
    audit.record(actor.id(), "USER_UPDATED", id);
    return updated;
  }

  @PutMapping("/{id}/status")
  @PreAuthorize("hasAuthority('USER_WRITE')")
  UserView setStatus(
      @PathVariable UUID id,
      @RequestBody StatusRequest request,
      @AuthenticationPrincipal PlatformPrincipal actor) {
    UserView changed = admin.setStatus(id, request.status());
    audit.record(
        actor.id(), changed.status() == UserStatus.DISABLED ? "USER_DISABLED" : "USER_ENABLED", id);
    return changed;
  }

  @PutMapping("/{id}/password")
  @PreAuthorize("hasAuthority('USER_WRITE')")
  ResponseEntity<Void> resetPassword(
      @PathVariable UUID id,
      @RequestBody PasswordRequest request,
      @AuthenticationPrincipal PlatformPrincipal actor) {
    admin.resetPassword(id, request.password());
    audit.record(actor.id(), "USER_PASSWORD_RESET", id);
    return ResponseEntity.noContent().build();
  }

  @PutMapping("/{id}/platform-roles")
  @PreAuthorize("hasAuthority('ROLE_ASSIGN')")
  UserView setPlatformRoles(
      @PathVariable UUID id,
      @RequestBody RolesRequest request,
      @AuthenticationPrincipal PlatformPrincipal actor) {
    UserView changed = admin.setPlatformRoles(id, request.roles());
    audit.record(actor.id(), "USER_ROLES_CHANGED", id);
    return changed;
  }
}
