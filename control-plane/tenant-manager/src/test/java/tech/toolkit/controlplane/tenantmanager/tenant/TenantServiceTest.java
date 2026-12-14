package tech.toolkit.controlplane.tenantmanager.tenant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;

@Transactional
class TenantServiceTest extends IntegrationTestBase {

  @Autowired TenantService tenants;

  private static String slug(String prefix) {
    return prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
  }

  @Test
  void createsAnActiveTenant() {
    String slug = slug("acme");

    Tenant tenant = tenants.create(new CreateTenant(slug, "  Acme Corp  "));

    assertThat(tenant.getId()).isNotNull();
    assertThat(tenant.getSlug()).isEqualTo(slug);
    assertThat(tenant.getName()).isEqualTo("Acme Corp");
    assertThat(tenant.getStatus()).isEqualTo(TenantStatus.ACTIVE);
    assertThat(tenant.getCreatedAt()).isNotNull();
    assertThat(tenants.get(tenant.getId()).getSlug()).isEqualTo(slug);
  }

  @Test
  void slugMustBeLowercaseDnsLikeAndUnique() {
    for (String bad :
        new String[] {"A-Upper", "x", "-leading", "has space", "under_score", "", null}) {
      assertThatThrownBy(() -> tenants.create(new CreateTenant(bad, "Name")))
          .as("slug %s", bad)
          .isInstanceOf(InvalidRequestException.class);
    }
    assertThatThrownBy(() -> tenants.create(new CreateTenant("a".repeat(64), "Name")))
        .isInstanceOf(InvalidRequestException.class);

    String slug = slug("dup");
    tenants.create(new CreateTenant(slug, "First"));
    assertThatThrownBy(() -> tenants.create(new CreateTenant(slug, "Second")))
        .isInstanceOf(ConflictException.class);
  }

  @Test
  void nameIsRequiredAndBounded() {
    for (String bad : new String[] {null, "", "   ", "n".repeat(101)}) {
      assertThatThrownBy(() -> tenants.create(new CreateTenant(slug("nm"), bad)))
          .isInstanceOf(InvalidRequestException.class);
    }
  }

  @Test
  void updateChangesOnlyTheName() {
    Tenant tenant = tenants.create(new CreateTenant(slug("rename"), "Old"));

    Tenant updated = tenants.update(tenant.getId(), new UpdateTenant("New"));

    assertThat(updated.getName()).isEqualTo("New");
    assertThat(updated.getSlug()).isEqualTo(tenant.getSlug());
    assertThat(tenants.update(tenant.getId(), new UpdateTenant(null)).getName()).isEqualTo("New");
    assertThatThrownBy(() -> tenants.update(tenant.getId(), new UpdateTenant(" ")))
        .isInstanceOf(InvalidRequestException.class);
  }

  @Test
  void suspendAndReactivate() {
    Tenant tenant = tenants.create(new CreateTenant(slug("susp"), "Susp"));

    assertThat(tenants.setStatus(tenant.getId(), TenantStatus.SUSPENDED).getStatus())
        .isEqualTo(TenantStatus.SUSPENDED);
    assertThat(tenants.setStatus(tenant.getId(), TenantStatus.SUSPENDED).getStatus())
        .isEqualTo(TenantStatus.SUSPENDED);
    assertThat(tenants.setStatus(tenant.getId(), TenantStatus.ACTIVE).getStatus())
        .isEqualTo(TenantStatus.ACTIVE);
    assertThatThrownBy(() -> tenants.setStatus(tenant.getId(), null))
        .isInstanceOf(InvalidRequestException.class);
  }

  @Test
  void unknownTenantIsNotFound() {
    UUID id = UUID.randomUUID();
    assertThatThrownBy(() -> tenants.get(id)).isInstanceOf(NotFoundException.class);
    assertThatThrownBy(() -> tenants.update(id, new UpdateTenant("x")))
        .isInstanceOf(NotFoundException.class);
    assertThatThrownBy(() -> tenants.setStatus(id, TenantStatus.ACTIVE))
        .isInstanceOf(NotFoundException.class);
  }

  @Test
  void listFiltersByNameSlugAndStatusAndEscapesWildcards() {
    String marker = "mk" + UUID.randomUUID().toString().substring(0, 8);
    Tenant a = tenants.create(new CreateTenant(marker + "-a", "Alpha " + marker));
    tenants.create(new CreateTenant(marker + "-b", "Beta"));
    tenants.setStatus(a.getId(), TenantStatus.SUSPENDED);

    assertThat(tenants.list(marker, null, PageRequest.of(0, 10)).getTotalElements()).isEqualTo(2);
    assertThat(tenants.list(marker.toUpperCase(), null, PageRequest.of(0, 10)).getTotalElements())
        .isEqualTo(2);
    assertThat(tenants.list("alpha", TenantStatus.SUSPENDED, PageRequest.of(0, 10)).getContent())
        .extracting(Tenant::getSlug)
        .containsExactly(marker + "-a");
    assertThat(tenants.list(marker, TenantStatus.ACTIVE, PageRequest.of(0, 10)).getContent())
        .extracting(Tenant::getSlug)
        .containsExactly(marker + "-b");
    assertThat(tenants.list("100%", null, PageRequest.of(0, 10)).getContent()).isEmpty();
    assertThat(tenants.list("  ", null, PageRequest.of(0, 1)).getContent()).hasSize(1);
  }

  @Test
  void findAllByIdReturnsOnlyKnownTenants() {
    Tenant tenant = tenants.create(new CreateTenant(slug("byid"), "ById"));

    assertThat(tenants.findAllById(List.of(tenant.getId(), UUID.randomUUID())))
        .extracting(Tenant::getId)
        .containsExactly(tenant.getId());
    assertThat(tenants.findAllById(List.of())).isEmpty();
  }

  @Test
  void tenantToStringIsShort() {
    Tenant tenant = tenants.create(new CreateTenant(slug("str"), "Str"));
    assertThat(tenant.toString()).contains(tenant.getId().toString());
  }
}
