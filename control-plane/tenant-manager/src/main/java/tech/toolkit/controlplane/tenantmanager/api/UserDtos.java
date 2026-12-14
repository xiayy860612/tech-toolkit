package tech.toolkit.controlplane.tenantmanager.api;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.role.Permission;
import tech.toolkit.controlplane.tenantmanager.role.PlatformRole;

/** Wire shapes of the user endpoints, as in contracts/tenant-manager-api.yaml. */
public final class UserDtos {

  private UserDtos() {}

  public record UserView(
      UUID id,
      String username,
      String email,
      String displayName,
      UserStatus status,
      List<String> platformRoles,
      Instant createdAt) {

    static UserView of(User user, Collection<PlatformRole> roles) {
      return new UserView(
          user.getId(),
          user.getUsername(),
          user.getEmail(),
          user.getDisplayName(),
          user.getStatus(),
          roles.stream().map(Enum::name).sorted().toList(),
          user.getCreatedAt());
    }
  }

  public record UserPage(List<UserView> items, int page, int size, long total) {}

  public record MeView(
      UUID id,
      String username,
      String displayName,
      List<String> platformRoles,
      List<String> permissions) {}

  /** Required fields are checked after authorization, inside the service. */
  public record CreateUserRequest(
      String username,
      String email,
      String displayName,
      String password,
      Set<PlatformRole> platformRoles) {

    @Override
    public String toString() {
      return "CreateUserRequest[username=" + username + "]";
    }
  }

  public record UpdateUserRequest(String username, String email, String displayName) {}

  public record StatusRequest(UserStatus status) {}

  public record PasswordRequest(String password) {

    @Override
    public String toString() {
      return "PasswordRequest[redacted]";
    }
  }

  public record RolesRequest(Set<PlatformRole> roles) {}

  static List<String> names(Collection<? extends Enum<?>> values) {
    return values.stream().map(Enum::name).sorted().toList();
  }

  static List<String> permissionNames(Set<Permission> permissions) {
    return names(permissions);
  }
}
