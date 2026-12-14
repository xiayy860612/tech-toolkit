package tech.toolkit.controlplane.tenantmanager.role;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tech.toolkit.controlplane.tenantmanager.identity.CreateUser;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;

class BootstrapAdminTest {

  private final UserService users = mock(UserService.class);
  private final RoleService roles = mock(RoleService.class);

  private BootstrapAdmin with(String username, String email, String password) {
    return new BootstrapAdmin(users, roles, new BootstrapProperties(username, email, password));
  }

  @Test
  void createsTheFirstAdminOnlyWhenNoUserExists() {
    User created = mock(User.class);
    UUID id = UUID.randomUUID();
    when(created.getId()).thenReturn(id);
    when(users.count()).thenReturn(0L);
    when(users.create(any(CreateUser.class))).thenReturn(created);

    with("root", "root@example.com", "a-long-initial-password").run(null);

    verify(users).create(any(CreateUser.class));
    verify(roles).setRoles(id, Set.of(PlatformRole.PLATFORM_ADMIN));
  }

  @Test
  void doesNothingOnceUsersExist() {
    when(users.count()).thenReturn(3L);

    with("root", "root@example.com", "a-long-initial-password").run(null);

    verify(users, never()).create(any());
    verify(roles, never()).setRoles(any(), any());
  }

  @Test
  void doesNothingWhenNotConfigured() {
    with(null, null, null).run(null);
    with("", "", "").run(null);

    verify(users, never()).create(any());
  }

  @Test
  void partialConfigurationFailsStartup() {
    assertThatThrownBy(() -> with("root", null, "a-long-initial-password").run(null))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageNotContaining("a-long-initial-password");
  }
}
