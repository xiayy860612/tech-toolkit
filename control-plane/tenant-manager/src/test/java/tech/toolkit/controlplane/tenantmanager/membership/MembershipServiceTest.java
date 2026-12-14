package tech.toolkit.controlplane.tenantmanager.membership;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.support.MutableClock;
import tech.toolkit.controlplane.tenantmanager.tenant.CreateTenant;
import tech.toolkit.controlplane.tenantmanager.tenant.Tenant;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantService;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantStatus;

@Transactional
class MembershipServiceTest extends IntegrationTestBase {

  @Autowired MembershipService memberships;
  @Autowired TenantService tenants;
  @Autowired MutableClock clock;

  private Tenant newTenant(String prefix) {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    return tenants.create(new CreateTenant(prefix + "-" + suffix, prefix));
  }

  @Test
  void addsAUserToSeveralTenantsAndAUserTenantPairIsUnique() {
    User user = newUser("m");
    Tenant one = newTenant("one");
    Tenant two = newTenant("two");

    Member member = memberships.add(one.getId(), user.getId());
    memberships.add(two.getId(), user.getId());

    assertThat(member.userId()).isEqualTo(user.getId());
    assertThat(member.username()).isEqualTo(user.getUsername());
    assertThat(member.displayName()).isEqualTo(user.getDisplayName());
    assertThat(member.joinedAt()).isNotNull();
    assertThatThrownBy(() -> memberships.add(one.getId(), user.getId()))
        .isInstanceOf(ConflictException.class);
  }

  @Test
  void disabledUsersAndSuspendedTenantsCannotBeAdded() {
    User disabled = newUser("off");
    userService.setStatus(disabled.getId(), UserStatus.DISABLED);
    Tenant suspended = newTenant("susp");
    tenants.setStatus(suspended.getId(), TenantStatus.SUSPENDED);
    Tenant active = newTenant("act");
    User ok = newUser("on");

    assertThatThrownBy(() -> memberships.add(active.getId(), disabled.getId()))
        .isInstanceOf(ConflictException.class);
    assertThatThrownBy(() -> memberships.add(suspended.getId(), ok.getId()))
        .isInstanceOf(ConflictException.class);
  }

  @Test
  void unknownTenantOrUserIsNotFound() {
    User user = newUser("known");
    Tenant tenant = newTenant("known");

    assertThatThrownBy(() -> memberships.add(UUID.randomUUID(), user.getId()))
        .isInstanceOf(NotFoundException.class);
    assertThatThrownBy(() -> memberships.add(tenant.getId(), UUID.randomUUID()))
        .isInstanceOf(NotFoundException.class);
    assertThatThrownBy(() -> memberships.list(UUID.randomUUID(), PageRequest.of(0, 10)))
        .isInstanceOf(NotFoundException.class);
    assertThatThrownBy(() -> memberships.tenantsOf(UUID.randomUUID()))
        .isInstanceOf(NotFoundException.class);
  }

  @Test
  void removeDeletesTheLinkAndMissingLinkIsNotFound() {
    User user = newUser("rm");
    Tenant tenant = newTenant("rm");
    memberships.add(tenant.getId(), user.getId());

    memberships.remove(tenant.getId(), user.getId());

    assertThat(memberships.list(tenant.getId(), PageRequest.of(0, 10)).getTotalElements()).isZero();
    assertThatThrownBy(() -> memberships.remove(tenant.getId(), user.getId()))
        .isInstanceOf(NotFoundException.class);
  }

  @Test
  void membersArePagedOldestFirstWithUserDetails() {
    Tenant tenant = newTenant("page");
    User a = newUser("pa");
    User b = newUser("pb");
    User c = newUser("pc");
    memberships.add(tenant.getId(), a.getId());
    clock.advance(Duration.ofSeconds(1));
    memberships.add(tenant.getId(), b.getId());
    clock.advance(Duration.ofSeconds(1));
    memberships.add(tenant.getId(), c.getId());

    var first = memberships.list(tenant.getId(), PageRequest.of(0, 2));
    var second = memberships.list(tenant.getId(), PageRequest.of(1, 2));

    assertThat(first.getTotalElements()).isEqualTo(3);
    assertThat(first.getContent()).hasSize(2);
    assertThat(second.getContent()).hasSize(1);
    assertThat(first.getContent().get(0).username()).isEqualTo(a.getUsername());
  }

  @Test
  void reverseLookupListsTheTenantsOfAUser() {
    User user = newUser("rev");
    Tenant one = newTenant("rev1");
    Tenant two = newTenant("rev2");
    newTenant("rev3");
    memberships.add(one.getId(), user.getId());
    memberships.add(two.getId(), user.getId());

    assertThat(memberships.tenantsOf(user.getId()))
        .extracting(Tenant::getId)
        .containsExactlyInAnyOrder(one.getId(), two.getId());
    assertThat(memberships.tenantsOf(newUser("none").getId())).isEmpty();
  }

  @Test
  void existingMembershipsSurviveUserDisableAndTenantSuspension() {
    User user = newUser("keep");
    Tenant tenant = newTenant("keep");
    memberships.add(tenant.getId(), user.getId());

    userService.setStatus(user.getId(), UserStatus.DISABLED);
    tenants.setStatus(tenant.getId(), TenantStatus.SUSPENDED);

    assertThat(memberships.list(tenant.getId(), PageRequest.of(0, 10)).getTotalElements())
        .isEqualTo(1);
    assertThat(memberships.tenantsOf(user.getId())).hasSize(1);
  }
}
