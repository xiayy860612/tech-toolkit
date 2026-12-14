package tech.toolkit.controlplane.tenantmanager.api;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.role.PlatformRole;
import tech.toolkit.controlplane.tenantmanager.role.RoleService;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.support.OidcFlow;
import tech.toolkit.controlplane.tenantmanager.tenant.CreateTenant;
import tech.toolkit.controlplane.tenantmanager.tenant.Tenant;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantService;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantStatus;

class TenantsApiTest extends IntegrationTestBase {

  private static final String PROBLEM = "application/problem+json";

  @Autowired MockMvc mvc;
  @Autowired RoleService roles;
  @Autowired TenantService tenants;

  private String tokenWith(PlatformRole... assigned) throws Exception {
    User user = newUser("t");
    if (assigned.length > 0) {
      roles.setRoles(user.getId(), Set.of(assigned));
    }
    return new OidcFlow(mvc).login(user.getUsername(), PASSWORD).accessToken();
  }

  private ResultActions call(MockHttpServletRequestBuilder request, String token) throws Exception {
    return mvc.perform(request.header("Authorization", "Bearer " + token));
  }

  private static MockHttpServletRequestBuilder withBody(
      MockHttpServletRequestBuilder request, String body) {
    return request.contentType(MediaType.APPLICATION_JSON).content(body);
  }

  private Tenant newTenant(String prefix) {
    return tenants.create(
        new CreateTenant(prefix + "-" + UUID.randomUUID().toString().substring(0, 8), prefix));
  }

  private static String createBody(String slug, String name) {
    return "{\"slug\":\"" + slug + "\",\"name\":\"" + name + "\"}";
  }

  // ---- permission matrix ----

  @Test
  void auditorReadsButNeverWrites() throws Exception {
    String token = tokenWith(PlatformRole.PLATFORM_AUDITOR);
    Tenant tenant = newTenant("aud");
    User user = newUser("aud-member");

    call(get("/api/v1/tenants"), token).andExpect(status().isOk());
    call(get("/api/v1/tenants/" + tenant.getId()), token).andExpect(status().isOk());
    call(get("/api/v1/tenants/" + tenant.getId() + "/members"), token).andExpect(status().isOk());
    call(get("/api/v1/users/" + user.getId() + "/tenants"), token).andExpect(status().isOk());

    call(withBody(post("/api/v1/tenants"), createBody("aud-x", "X")), token)
        .andExpect(status().isForbidden())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM));
    call(withBody(patch("/api/v1/tenants/" + tenant.getId()), "{\"name\":\"y\"}"), token)
        .andExpect(status().isForbidden());
    call(
            withBody(
                put("/api/v1/tenants/" + tenant.getId() + "/status"), "{\"status\":\"SUSPENDED\"}"),
            token)
        .andExpect(status().isForbidden());
    call(
            withBody(
                post("/api/v1/tenants/" + tenant.getId() + "/members"),
                "{\"userId\":\"" + user.getId() + "\"}"),
            token)
        .andExpect(status().isForbidden());
    call(delete("/api/v1/tenants/" + tenant.getId() + "/members/" + user.getId()), token)
        .andExpect(status().isForbidden());
  }

  @Test
  void operatorMayWriteTenantsAndMembers() throws Exception {
    String token = tokenWith(PlatformRole.PLATFORM_OPERATOR);
    String slug = "op-" + UUID.randomUUID().toString().substring(0, 8);
    User user = newUser("op-member");

    String id =
        call(withBody(post("/api/v1/tenants"), createBody(slug, "Op Corp")), token)
            .andExpect(status().isCreated())
            .andExpect(header().string("Location", containsString("/api/v1/tenants/")))
            .andExpect(jsonPath("$.slug").value(slug))
            .andExpect(jsonPath("$.status").value("ACTIVE"))
            .andReturn()
            .getResponse()
            .getContentAsString()
            .replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

    call(
            withBody(
                post("/api/v1/tenants/" + id + "/members"),
                "{\"userId\":\"" + user.getId() + "\"}"),
            token)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.userId").value(user.getId().toString()))
        .andExpect(jsonPath("$.username").value(user.getUsername()))
        .andExpect(jsonPath("$.joinedAt").exists());
    call(delete("/api/v1/tenants/" + id + "/members/" + user.getId()), token)
        .andExpect(status().isNoContent());
  }

  @Test
  void aUserWithoutRolesSeesNoTenants() throws Exception {
    call(get("/api/v1/tenants"), tokenWith()).andExpect(status().isForbidden());
  }

  // ---- tenants ----

  @Test
  void createValidatesAndRejectsDuplicateSlug() throws Exception {
    String token = tokenWith(PlatformRole.PLATFORM_ADMIN);
    Tenant existing = newTenant("dup");

    call(withBody(post("/api/v1/tenants"), createBody(existing.getSlug(), "Again")), token)
        .andExpect(status().isConflict())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM));
    call(withBody(post("/api/v1/tenants"), createBody("Bad Slug", "Name")), token)
        .andExpect(status().isBadRequest());
    call(withBody(post("/api/v1/tenants"), "{}"), token).andExpect(status().isBadRequest());
  }

  @Test
  void listFiltersAndPaginates() throws Exception {
    String token = tokenWith(PlatformRole.PLATFORM_AUDITOR);
    String marker = "zz" + UUID.randomUUID().toString().substring(0, 8);
    tenants.create(new CreateTenant(marker + "-a", "A"));
    tenants.create(new CreateTenant(marker + "-b", "B"));
    Tenant c = tenants.create(new CreateTenant(marker + "-c", "C"));
    tenants.setStatus(c.getId(), TenantStatus.SUSPENDED);

    call(get("/api/v1/tenants").param("q", marker), token)
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items.length()").value(3));
    call(get("/api/v1/tenants").param("q", marker).param("size", "2"), token)
        .andExpect(jsonPath("$.items.length()").value(2))
        .andExpect(jsonPath("$.size").value(2));
    call(get("/api/v1/tenants").param("q", marker).param("status", "SUSPENDED"), token)
        .andExpect(jsonPath("$.total").value(1));
    call(get("/api/v1/tenants").param("size", "0"), token).andExpect(status().isBadRequest());
  }

  @Test
  void getUpdateAndStatus() throws Exception {
    String token = tokenWith(PlatformRole.PLATFORM_ADMIN);
    Tenant tenant = newTenant("upd");

    call(get("/api/v1/tenants/" + tenant.getId()), token)
        .andExpect(jsonPath("$.slug").value(tenant.getSlug()));
    call(withBody(patch("/api/v1/tenants/" + tenant.getId()), "{\"name\":\"Renamed\"}"), token)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Renamed"))
        .andExpect(jsonPath("$.slug").value(tenant.getSlug()));
    call(
            withBody(
                put("/api/v1/tenants/" + tenant.getId() + "/status"), "{\"status\":\"SUSPENDED\"}"),
            token)
        .andExpect(jsonPath("$.status").value("SUSPENDED"));
    call(get("/api/v1/tenants/" + UUID.randomUUID()), token)
        .andExpect(status().isNotFound())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM));
    call(withBody(put("/api/v1/tenants/" + tenant.getId() + "/status"), "{}"), token)
        .andExpect(status().isBadRequest());
  }

  // ---- members ----

  @Test
  void memberLifecycleAndInvariants() throws Exception {
    String token = tokenWith(PlatformRole.PLATFORM_ADMIN);
    Tenant tenant = newTenant("mem");
    Tenant suspended = newTenant("susp");
    tenants.setStatus(suspended.getId(), TenantStatus.SUSPENDED);
    User user = newUser("mem-user");
    User disabled = newUser("mem-off");
    userService.setStatus(disabled.getId(), UserStatus.DISABLED);
    String add = "/api/v1/tenants/" + tenant.getId() + "/members";

    call(withBody(post(add), "{\"userId\":\"" + user.getId() + "\"}"), token)
        .andExpect(status().isCreated());
    call(withBody(post(add), "{\"userId\":\"" + user.getId() + "\"}"), token)
        .andExpect(status().isConflict());
    call(withBody(post(add), "{\"userId\":\"" + disabled.getId() + "\"}"), token)
        .andExpect(status().isConflict());
    call(
            withBody(
                post("/api/v1/tenants/" + suspended.getId() + "/members"),
                "{\"userId\":\"" + user.getId() + "\"}"),
            token)
        .andExpect(status().isConflict());
    call(withBody(post(add), "{\"userId\":\"" + UUID.randomUUID() + "\"}"), token)
        .andExpect(status().isNotFound());
    call(withBody(post(add), "{}"), token).andExpect(status().isBadRequest());

    call(get(add), token)
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].userId").value(user.getId().toString()));
    call(get("/api/v1/users/" + user.getId() + "/tenants"), token)
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].id").value(tenant.getId().toString()));

    call(delete(add + "/" + user.getId()), token).andExpect(status().isNoContent());
    call(delete(add + "/" + user.getId()), token).andExpect(status().isNotFound());
    call(get(add), token).andExpect(jsonPath("$.total").value(0));
  }

  @Test
  void membersOfUnknownTenantAndTenantsOfUnknownUserAre404() throws Exception {
    String token = tokenWith(PlatformRole.PLATFORM_AUDITOR);

    call(get("/api/v1/tenants/" + UUID.randomUUID() + "/members"), token)
        .andExpect(status().isNotFound());
    call(get("/api/v1/users/" + UUID.randomUUID() + "/tenants"), token)
        .andExpect(status().isNotFound());
  }

  @Test
  void memberPaginationIsValidated() throws Exception {
    String token = tokenWith(PlatformRole.PLATFORM_AUDITOR);
    Tenant tenant = newTenant("pg");

    call(get("/api/v1/tenants/" + tenant.getId() + "/members").param("page", "-1"), token)
        .andExpect(status().isBadRequest());
    call(get("/api/v1/tenants/" + tenant.getId() + "/members").param("size", "101"), token)
        .andExpect(status().isBadRequest());
  }
}
