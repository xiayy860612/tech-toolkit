package tech.toolkit.controlplane.tenantmanager.api;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.CreateUserRequest;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.UpdateUserRequest;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.UserPage;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.UserView;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;
import tech.toolkit.controlplane.tenantmanager.common.Paging;
import tech.toolkit.controlplane.tenantmanager.identity.CreateUser;
import tech.toolkit.controlplane.tenantmanager.identity.UpdateUser;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.role.PlatformRole;
import tech.toolkit.controlplane.tenantmanager.role.RoleService;

/** Use cases that span identity and roles, each in one transaction. */
@Service
@Transactional
public class UserAdminService {

  private final UserService users;
  private final RoleService roles;

  UserAdminService(UserService users, RoleService roles) {
    this.users = users;
    this.roles = roles;
  }

  @Transactional(readOnly = true)
  public UserView get(UUID id) {
    return view(users.get(id));
  }

  @Transactional(readOnly = true)
  public UserPage list(String query, UserStatus status, int page, int size) {
    Sort sort = Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by("id"));
    Page<User> result = users.list(query, status, Paging.of(page, size, sort));
    Map<UUID, Set<PlatformRole>> rolesById =
        roles.rolesOf(result.getContent().stream().map(User::getId).toList());
    List<UserView> items =
        result.getContent().stream()
            .map(user -> UserView.of(user, rolesById.getOrDefault(user.getId(), Set.of())))
            .toList();
    return new UserPage(items, page, size, result.getTotalElements());
  }

  public UserView create(CreateUserRequest request) {
    User user =
        users.create(
            new CreateUser(
                required(request.username(), "username"),
                required(request.email(), "email"),
                required(request.displayName(), "displayName"),
                required(request.password(), "password")));
    if (request.platformRoles() != null && !request.platformRoles().isEmpty()) {
      roles.setRoles(user.getId(), request.platformRoles());
    }
    return view(user);
  }

  public UserView update(UUID id, UpdateUserRequest request) {
    return view(
        users.update(
            id, new UpdateUser(request.username(), request.email(), request.displayName())));
  }

  public UserView setStatus(UUID id, UserStatus status) {
    if (status == null) {
      throw new InvalidRequestException("缺少字段：status");
    }
    if (status == UserStatus.DISABLED) {
      roles.assertNotLastActiveAdmin(id);
    }
    return view(users.setStatus(id, status));
  }

  public void resetPassword(UUID id, String password) {
    users.resetPassword(id, required(password, "password"));
  }

  public UserView setPlatformRoles(UUID id, Set<PlatformRole> wanted) {
    if (wanted == null) {
      throw new InvalidRequestException("缺少字段：roles");
    }
    roles.setRoles(id, wanted);
    return view(users.get(id));
  }

  private UserView view(User user) {
    return UserView.of(user, roles.rolesOf(user.getId()));
  }

  private static String required(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new InvalidRequestException("缺少字段：" + field);
    }
    return value;
  }
}
