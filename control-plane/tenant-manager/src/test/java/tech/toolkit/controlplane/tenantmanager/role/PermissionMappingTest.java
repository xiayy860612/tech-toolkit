package tech.toolkit.controlplane.tenantmanager.role;

import static org.assertj.core.api.Assertions.assertThat;
import static tech.toolkit.controlplane.tenantmanager.role.Permission.MEMBER_WRITE;
import static tech.toolkit.controlplane.tenantmanager.role.Permission.ROLE_ASSIGN;
import static tech.toolkit.controlplane.tenantmanager.role.Permission.TENANT_READ;
import static tech.toolkit.controlplane.tenantmanager.role.Permission.TENANT_WRITE;
import static tech.toolkit.controlplane.tenantmanager.role.Permission.USER_READ;
import static tech.toolkit.controlplane.tenantmanager.role.Permission.USER_WRITE;

import java.util.EnumSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

class PermissionMappingTest {

  @Test
  void adminHasEverything() {
    assertThat(PlatformRole.PLATFORM_ADMIN.permissions())
        .isEqualTo(EnumSet.allOf(Permission.class));
  }

  @Test
  void operatorWritesTenantsAndMembersButOnlyReadsUsers() {
    assertThat(PlatformRole.PLATFORM_OPERATOR.permissions())
        .containsExactlyInAnyOrder(USER_READ, TENANT_READ, TENANT_WRITE, MEMBER_WRITE)
        .doesNotContain(USER_WRITE, ROLE_ASSIGN);
  }

  @Test
  void auditorIsReadOnly() {
    assertThat(PlatformRole.PLATFORM_AUDITOR.permissions())
        .containsExactlyInAnyOrder(USER_READ, TENANT_READ);
  }

  @Test
  void permissionsOfSeveralRolesAreTheirUnion() {
    assertThat(
            PlatformRole.permissionsOf(
                Set.of(PlatformRole.PLATFORM_AUDITOR, PlatformRole.PLATFORM_OPERATOR)))
        .containsExactlyInAnyOrder(USER_READ, TENANT_READ, TENANT_WRITE, MEMBER_WRITE);
    assertThat(PlatformRole.permissionsOf(Set.of())).isEmpty();
  }
}
