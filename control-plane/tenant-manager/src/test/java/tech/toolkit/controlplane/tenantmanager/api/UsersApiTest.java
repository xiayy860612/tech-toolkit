package tech.toolkit.controlplane.tenantmanager.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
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
import tech.toolkit.controlplane.tenantmanager.support.TestJwts;

class UsersApiTest extends IntegrationTestBase {

  private static final String PROBLEM = "application/problem+json";

  @Autowired MockMvc mvc;
  @Autowired RoleService roles;

  @Value("${tenant-manager.issuer-uri}")
  String issuer;

  private User userWith(String prefix, PlatformRole... assigned) {
    User user = newUser(prefix);
    if (assigned.length > 0) {
      roles.setRoles(user.getId(), Set.of(assigned));
    }
    return user;
  }

  private String tokenOf(User user) throws Exception {
    return new OidcFlow(mvc).login(user.getUsername(), PASSWORD).accessToken();
  }

  private ResultActions call(MockHttpServletRequestBuilder request, String token) throws Exception {
    return mvc.perform(request.header("Authorization", "Bearer " + token));
  }

  private static MockHttpServletRequestBuilder withBody(
      MockHttpServletRequestBuilder request, String body) {
    return request.contentType(MediaType.APPLICATION_JSON).content(body);
  }

  private static String json(String... pairs) {
    StringBuilder out = new StringBuilder("{");
    for (int i = 0; i < pairs.length; i += 2) {
      if (i > 0) {
        out.append(',');
      }
      out.append('"').append(pairs[i]).append("\":").append(pairs[i + 1]);
    }
    return out.append('}').toString();
  }

  private static String q(String value) {
    return "\"" + value + "\"";
  }

  // ---- authentication ----

  @Test
  void missingOrGarbageTokenIs401Problem() throws Exception {
    mvc.perform(get("/api/v1/me"))
        .andExpect(status().isUnauthorized())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM))
        .andExpect(header().string("WWW-Authenticate", containsString("Bearer")))
        .andExpect(jsonPath("$.status").value(401))
        .andExpect(jsonPath("$.title").exists());

    call(get("/api/v1/me"), "not-a-jwt")
        .andExpect(status().isUnauthorized())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM));
  }

  @Test
  void wrongAudienceIssuerOrExpiryIs401() throws Exception {
    User user = userWith("tok", PlatformRole.PLATFORM_AUDITOR);
    String sub = user.getId().toString();
    Instant now = Instant.now();

    String good = TestJwts.sign(sub, issuer, "tenant-manager-api", now, now.plusSeconds(300));
    call(get("/api/v1/me"), good).andExpect(status().isOk());

    String wrongAudience = TestJwts.sign(sub, issuer, "someone-else", now, now.plusSeconds(300));
    String wrongIssuer =
        TestJwts.sign(sub, "http://evil.example", "tenant-manager-api", now, now.plusSeconds(300));
    String expired =
        TestJwts.sign(
            sub,
            issuer,
            "tenant-manager-api",
            now.minus(Duration.ofHours(1)),
            now.minus(Duration.ofMinutes(30)));
    for (String bad : new String[] {wrongAudience, wrongIssuer, expired}) {
      call(get("/api/v1/me"), bad)
          .andExpect(status().isUnauthorized())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM));
    }
  }

  @Test
  void tokenForAnUnknownOrMalformedSubjectIs401() throws Exception {
    Instant now = Instant.now();
    for (String sub : new String[] {UUID.randomUUID().toString(), "not-a-uuid"}) {
      String token = TestJwts.sign(sub, issuer, "tenant-manager-api", now, now.plusSeconds(300));
      call(get("/api/v1/me"), token).andExpect(status().isUnauthorized());
    }
  }

  @Test
  void authorizationComesFromTheDatabaseNotFromTheToken() throws Exception {
    User user = userWith("live", PlatformRole.PLATFORM_ADMIN);
    String token = tokenOf(user);
    call(get("/api/v1/users"), token).andExpect(status().isOk());

    clearAdmins();
    roles.setRoles(user.getId(), Set.of(PlatformRole.PLATFORM_AUDITOR));
    call(withBody(post("/api/v1/users"), "{}"), token)
        .andExpect(status().isForbidden())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM));

    userService.setStatus(user.getId(), UserStatus.DISABLED);
    call(get("/api/v1/users"), token).andExpect(status().isUnauthorized());
  }

  // ---- /me ----

  @Test
  void meReportsIdentityRolesAndPermissions() throws Exception {
    User user = userWith("me", PlatformRole.PLATFORM_OPERATOR);

    call(get("/api/v1/me"), tokenOf(user))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(user.getId().toString()))
        .andExpect(jsonPath("$.username").value(user.getUsername()))
        .andExpect(jsonPath("$.displayName").value(user.getDisplayName()))
        .andExpect(jsonPath("$.platformRoles[0]").value("PLATFORM_OPERATOR"))
        .andExpect(
            jsonPath("$.permissions")
                .value(
                    containsInAnyOrder("USER_READ", "TENANT_READ", "TENANT_WRITE", "MEMBER_WRITE")))
        .andExpect(content().string(not(containsString("password"))));
  }

  // ---- permission matrix ----

  @Test
  void auditorAndOperatorCanReadUsersButNotWrite() throws Exception {
    for (PlatformRole role :
        new PlatformRole[] {PlatformRole.PLATFORM_AUDITOR, PlatformRole.PLATFORM_OPERATOR}) {
      User caller = userWith("ro", role);
      User target = newUser("target");
      String token = tokenOf(caller);
      String id = target.getId().toString();

      call(get("/api/v1/users"), token).andExpect(status().isOk());
      call(get("/api/v1/users/" + id), token).andExpect(status().isOk());
      call(withBody(post("/api/v1/users"), json("username", q("x-" + id.substring(0, 8)))), token)
          .andExpect(status().isForbidden());
      call(withBody(patch("/api/v1/users/" + id), json("displayName", q("hacked"))), token)
          .andExpect(status().isForbidden());
      call(withBody(put("/api/v1/users/" + id + "/status"), json("status", q("DISABLED"))), token)
          .andExpect(status().isForbidden());
      call(
              withBody(
                  put("/api/v1/users/" + id + "/password"),
                  json("password", q("another-long-password"))),
              token)
          .andExpect(status().isForbidden());
      call(
              withBody(
                  put("/api/v1/users/" + id + "/platform-roles"),
                  json("roles", "[\"PLATFORM_ADMIN\"]")),
              token)
          .andExpect(status().isForbidden());
    }
  }

  @Test
  void aUserWithoutRolesCanDoNothing() throws Exception {
    String token = tokenOf(userWith("nobody"));

    call(get("/api/v1/me"), token).andExpect(status().isOk());
    call(get("/api/v1/users"), token).andExpect(status().isForbidden());
  }

  // ---- admin flows ----

  @Test
  void adminCreatesUserWithRolesAndTheyCanLogIn() throws Exception {
    String token = tokenOf(userWith("boss", PlatformRole.PLATFORM_ADMIN));
    String name = "new-" + UUID.randomUUID().toString().substring(0, 8);

    call(
            withBody(
                post("/api/v1/users"),
                json(
                    "username", q(name),
                    "email", q(name + "@example.com"),
                    "displayName", q("New Person"),
                    "password", q("a-fine-long-password"),
                    "platformRoles", "[\"PLATFORM_AUDITOR\"]")),
            token)
        .andExpect(status().isCreated())
        .andExpect(header().string("Location", containsString("/api/v1/users/")))
        .andExpect(jsonPath("$.username").value(name))
        .andExpect(jsonPath("$.status").value("ACTIVE"))
        .andExpect(jsonPath("$.platformRoles[0]").value("PLATFORM_AUDITOR"))
        .andExpect(jsonPath("$.password").doesNotExist())
        .andExpect(jsonPath("$.passwordHash").doesNotExist());

    assertThat(new OidcFlow(mvc).login(name, "a-fine-long-password").accessToken()).isNotBlank();
  }

  @Test
  void createValidatesAndRejectsDuplicates() throws Exception {
    String token = tokenOf(userWith("boss2", PlatformRole.PLATFORM_ADMIN));
    User existing = newUser("dup");

    String duplicate =
        json(
            "username", q(existing.getUsername().toUpperCase()),
            "email", q("fresh-" + UUID.randomUUID() + "@example.com"),
            "displayName", q("Dup"),
            "password", q("a-fine-long-password"));
    call(withBody(post("/api/v1/users"), duplicate), token)
        .andExpect(status().isConflict())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM));

    String shortPassword =
        json(
            "username", q("ok-" + UUID.randomUUID().toString().substring(0, 8)),
            "email", q("ok-" + UUID.randomUUID() + "@example.com"),
            "displayName", q("Short"),
            "password", q("short"));
    call(withBody(post("/api/v1/users"), shortPassword), token)
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM))
        .andExpect(content().string(not(containsString("\"short\""))));

    call(withBody(post("/api/v1/users"), "{}"), token).andExpect(status().isBadRequest());
    call(withBody(post("/api/v1/users"), "not json"), token).andExpect(status().isBadRequest());
  }

  @Test
  void listFiltersAndPaginates() throws Exception {
    String token = tokenOf(userWith("lister", PlatformRole.PLATFORM_AUDITOR));
    String marker = "zz" + UUID.randomUUID().toString().substring(0, 8);
    newUser(marker + "a");
    newUser(marker + "b");
    User disabled = newUser(marker + "c");
    userService.setStatus(disabled.getId(), UserStatus.DISABLED);

    call(get("/api/v1/users").param("q", marker), token)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items.length()").value(3))
        .andExpect(jsonPath("$.page").value(0));
    call(get("/api/v1/users").param("q", marker).param("size", "2"), token)
        .andExpect(jsonPath("$.items.length()").value(2))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.size").value(2));
    call(get("/api/v1/users").param("q", marker).param("status", "DISABLED"), token)
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].status").value("DISABLED"));
    call(get("/api/v1/users").param("size", "101"), token).andExpect(status().isBadRequest());
    call(get("/api/v1/users").param("page", "-1"), token).andExpect(status().isBadRequest());
  }

  @Test
  void getUnknownUserIs404Problem() throws Exception {
    String token = tokenOf(userWith("looker", PlatformRole.PLATFORM_AUDITOR));

    call(get("/api/v1/users/" + UUID.randomUUID()), token)
        .andExpect(status().isNotFound())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM));
    call(get("/api/v1/users/not-a-uuid"), token).andExpect(status().isBadRequest());
  }

  @Test
  void patchUpdatesProfileAndKeepsUniqueness() throws Exception {
    String token = tokenOf(userWith("editor", PlatformRole.PLATFORM_ADMIN));
    User target = newUser("edit");
    User other = newUser("taken");

    call(
            withBody(patch("/api/v1/users/" + target.getId()), json("displayName", q("Renamed"))),
            token)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.displayName").value("Renamed"))
        .andExpect(jsonPath("$.username").value(target.getUsername()));
    call(
            withBody(
                patch("/api/v1/users/" + target.getId()),
                json("email", q(other.getEmail().toUpperCase()))),
            token)
        .andExpect(status().isConflict());
  }

  @Test
  void disablingWorksButTheLastAdminIsProtected() throws Exception {
    clearAdmins();
    User admin = userWith("solo", PlatformRole.PLATFORM_ADMIN);
    String token = tokenOf(admin);
    User victim = newUser("victim");

    call(
            withBody(
                put("/api/v1/users/" + admin.getId() + "/status"), json("status", q("DISABLED"))),
            token)
        .andExpect(status().isConflict())
        .andExpect(content().contentTypeCompatibleWith(PROBLEM));

    call(
            withBody(
                put("/api/v1/users/" + victim.getId() + "/status"), json("status", q("DISABLED"))),
            token)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("DISABLED"));
    call(
            withBody(
                put("/api/v1/users/" + victim.getId() + "/status"), json("status", q("ACTIVE"))),
            token)
        .andExpect(jsonPath("$.status").value("ACTIVE"));
  }

  @Test
  void resetPasswordReturns204AndChangesTheLogin() throws Exception {
    String token = tokenOf(userWith("resetter", PlatformRole.PLATFORM_ADMIN));
    User target = newUser("resetme");

    call(
            withBody(
                put("/api/v1/users/" + target.getId() + "/password"),
                json("password", q("a-new-long-password"))),
            token)
        .andExpect(status().isNoContent())
        .andExpect(content().string(""));
    assertThat(new OidcFlow(mvc).login(target.getUsername(), "a-new-long-password")).isNotNull();

    call(
            withBody(
                put("/api/v1/users/" + target.getId() + "/password"), json("password", q("tiny"))),
            token)
        .andExpect(status().isBadRequest());
  }

  @Test
  void platformRolesAreReplacedAsAWholeAndLastAdminIsProtected() throws Exception {
    clearAdmins();
    User admin = userWith("only-admin", PlatformRole.PLATFORM_ADMIN);
    String token = tokenOf(admin);
    User target = newUser("rolee");

    call(
            withBody(
                put("/api/v1/users/" + target.getId() + "/platform-roles"),
                json("roles", "[\"PLATFORM_OPERATOR\",\"PLATFORM_AUDITOR\"]")),
            token)
        .andExpect(status().isOk())
        .andExpect(
            jsonPath("$.platformRoles")
                .value(containsInAnyOrder("PLATFORM_OPERATOR", "PLATFORM_AUDITOR")));

    call(
            withBody(
                put("/api/v1/users/" + admin.getId() + "/platform-roles"), json("roles", "[]")),
            token)
        .andExpect(status().isConflict());
    call(
            withBody(
                put("/api/v1/users/" + target.getId() + "/platform-roles"),
                json("roles", "[\"SUPERUSER\"]")),
            token)
        .andExpect(status().isBadRequest());
    call(get("/api/v1/users/" + target.getId()), token)
        .andExpect(jsonPath("$.platformRoles", hasItem("PLATFORM_OPERATOR")));
  }
}
