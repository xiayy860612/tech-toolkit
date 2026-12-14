package tech.toolkit.controlplane.tenantmanager.role;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static tech.toolkit.controlplane.tenantmanager.role.PlatformRole.PLATFORM_ADMIN;
import static tech.toolkit.controlplane.tenantmanager.role.PlatformRole.PLATFORM_AUDITOR;
import static tech.toolkit.controlplane.tenantmanager.role.PlatformRole.PLATFORM_OPERATOR;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.authserver.UserClaimsSource;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserAccessRevoked;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;

@Transactional
@RecordApplicationEvents
class RoleServiceTest extends IntegrationTestBase {

  @Autowired RoleService roles;
  @Autowired UserClaimsSource claims;
  @Autowired ApplicationEvents events;

  @BeforeEach
  void noAdminsYet() {
    clearAdmins();
  }

  @Test
  void newUsersHaveNoRoles() {
    User user = newUser("plain");

    assertThat(roles.rolesOf(user.getId())).isEmpty();
    assertThat(roles.permissionsOf(user.getId())).isEmpty();
  }

  @Test
  void setRolesReplacesTheWholeSet() {
    User user = newUser("multi");

    roles.setRoles(user.getId(), Set.of(PLATFORM_OPERATOR, PLATFORM_AUDITOR));
    assertThat(roles.rolesOf(user.getId()))
        .containsExactlyInAnyOrder(PLATFORM_OPERATOR, PLATFORM_AUDITOR);

    roles.setRoles(user.getId(), Set.of(PLATFORM_AUDITOR));
    assertThat(roles.rolesOf(user.getId())).containsExactly(PLATFORM_AUDITOR);
    assertThat(roles.permissionsOf(user.getId()))
        .containsExactlyInAnyOrder(Permission.USER_READ, Permission.TENANT_READ);
  }

  @Test
  void rolesOfSeveralUsersAreLoadedTogether() {
    User a = newUser("a");
    User b = newUser("b");
    roles.setRoles(a.getId(), Set.of(PLATFORM_AUDITOR));

    assertThat(roles.rolesOf(List.of(a.getId(), b.getId())))
        .containsEntry(a.getId(), Set.of(PLATFORM_AUDITOR))
        .doesNotContainKey(b.getId());
    assertThat(roles.rolesOf(List.<UUID>of())).isEmpty();
  }

  @Test
  void unknownUserIsNotFound() {
    assertThatThrownBy(() -> roles.setRoles(UUID.randomUUID(), Set.of(PLATFORM_AUDITOR)))
        .isInstanceOf(NotFoundException.class);
  }

  @Test
  void removingARoleRevokesGrantsButAddingOneDoesNot() {
    User user = newUser("revoke");

    roles.setRoles(user.getId(), Set.of(PLATFORM_OPERATOR));
    assertThat(events.stream(UserAccessRevoked.class)).isEmpty();

    roles.setRoles(user.getId(), Set.of(PLATFORM_OPERATOR, PLATFORM_AUDITOR));
    assertThat(events.stream(UserAccessRevoked.class)).isEmpty();

    roles.setRoles(user.getId(), Set.of(PLATFORM_AUDITOR));
    assertThat(events.stream(UserAccessRevoked.class))
        .extracting(UserAccessRevoked::userId)
        .containsExactly(user.getId());
  }

  @Test
  void theLastAdminCannotLoseTheRole() {
    User only = newUser("only");
    roles.setRoles(only.getId(), Set.of(PLATFORM_ADMIN));

    assertThatThrownBy(() -> roles.setRoles(only.getId(), Set.of(PLATFORM_AUDITOR)))
        .isInstanceOf(ConflictException.class);
    assertThatThrownBy(() -> roles.setRoles(only.getId(), Set.of()))
        .isInstanceOf(ConflictException.class);
    assertThat(roles.rolesOf(only.getId())).containsExactly(PLATFORM_ADMIN);
  }

  @Test
  void anAdminMayStepDownWhenAnotherActiveAdminExists() {
    User first = newUser("first");
    User second = newUser("second");
    roles.setRoles(first.getId(), Set.of(PLATFORM_ADMIN));
    roles.setRoles(second.getId(), Set.of(PLATFORM_ADMIN));

    roles.setRoles(first.getId(), Set.of());

    assertThat(roles.rolesOf(first.getId())).isEmpty();
  }

  @Test
  void aDisabledAdminDoesNotCountAsAnotherAdmin() {
    User active = newUser("active");
    User disabled = newUser("disabled");
    roles.setRoles(active.getId(), Set.of(PLATFORM_ADMIN));
    roles.setRoles(disabled.getId(), Set.of(PLATFORM_ADMIN));
    userService.setStatus(disabled.getId(), UserStatus.DISABLED);

    assertThatThrownBy(() -> roles.setRoles(active.getId(), Set.of()))
        .isInstanceOf(ConflictException.class);
  }

  @Test
  void disableGuardProtectsOnlyTheLastActiveAdmin() {
    User admin = newUser("guarded");
    User plain = newUser("plain");
    roles.setRoles(admin.getId(), Set.of(PLATFORM_ADMIN));

    roles.assertNotLastActiveAdmin(plain.getId());
    assertThatThrownBy(() -> roles.assertNotLastActiveAdmin(admin.getId()))
        .isInstanceOf(ConflictException.class);

    User other = newUser("other");
    roles.setRoles(other.getId(), Set.of(PLATFORM_ADMIN));
    roles.assertNotLastActiveAdmin(admin.getId());
  }

  @Test
  void tokensCarryTheRoleNames() {
    User user = newUser("claims");
    roles.setRoles(user.getId(), Set.of(PLATFORM_OPERATOR));

    assertThat(claims.platformRoles(user.getId())).containsExactly("PLATFORM_OPERATOR");
  }
}
