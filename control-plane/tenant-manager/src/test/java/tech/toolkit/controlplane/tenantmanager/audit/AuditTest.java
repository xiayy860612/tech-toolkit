package tech.toolkit.controlplane.tenantmanager.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.jayway.jsonpath.JsonPath;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.role.PlatformRole;
import tech.toolkit.controlplane.tenantmanager.role.RoleService;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.support.OidcFlow;

/** Every change leaves one audit line naming who did what to which id — and nothing personal. */
@ExtendWith(OutputCaptureExtension.class)
class AuditTest extends IntegrationTestBase {

  @Autowired MockMvc mvc;
  @Autowired RoleService roles;

  private String send(MockHttpServletRequestBuilder request, String token, String body)
      throws Exception {
    MockHttpServletRequestBuilder builder = request.header("Authorization", "Bearer " + token);
    if (body != null) {
      builder = builder.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return mvc.perform(builder).andReturn().getResponse().getContentAsString();
  }

  @Test
  void writesAreAuditedByIdOnly(CapturedOutput output) throws Exception {
    User actor = newUser("auditor");
    roles.setRoles(actor.getId(), Set.of(PlatformRole.PLATFORM_ADMIN));
    String token = new OidcFlow(mvc).login(actor.getUsername(), PASSWORD).accessToken();
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    String username = "audited-" + suffix;
    String email = username + "@example.com";
    String password = "audited-password-" + suffix;

    String userJson =
        send(
            post("/api/v1/users"),
            token,
            "{\"username\":\""
                + username
                + "\",\"email\":\""
                + email
                + "\",\"displayName\":\"Audited Person\",\"password\":\""
                + password
                + "\"}");
    String userId = JsonPath.read(userJson, "$.id");
    send(put("/api/v1/users/" + userId + "/status"), token, "{\"status\":\"DISABLED\"}");
    send(put("/api/v1/users/" + userId + "/status"), token, "{\"status\":\"ACTIVE\"}");
    send(
        put("/api/v1/users/" + userId + "/password"),
        token,
        "{\"password\":\"a-fresh-long-password\"}");
    send(
        put("/api/v1/users/" + userId + "/platform-roles"),
        token,
        "{\"roles\":[\"PLATFORM_AUDITOR\"]}");
    String tenantJson =
        send(post("/api/v1/tenants"), token, "{\"slug\":\"aud-" + suffix + "\",\"name\":\"Aud\"}");
    String tenantId = JsonPath.read(tenantJson, "$.id");
    send(
        post("/api/v1/tenants/" + tenantId + "/members"), token, "{\"userId\":\"" + userId + "\"}");
    send(delete("/api/v1/tenants/" + tenantId + "/members/" + userId), token, null);

    String logs = output.getAll();
    String actorId = actor.getId().toString();
    for (String action :
        new String[] {
          "USER_CREATED",
          "USER_DISABLED",
          "USER_ENABLED",
          "USER_PASSWORD_RESET",
          "USER_ROLES_CHANGED",
          "TENANT_CREATED",
          "MEMBER_ADDED",
          "MEMBER_REMOVED"
        }) {
      assertThat(logs).as(action).contains("action=" + action);
    }
    assertThat(logs).contains("actor=" + actorId).contains(userId).contains(tenantId);
    assertThat(logs)
        .doesNotContain(username)
        .doesNotContain(email)
        .doesNotContain("Audited Person")
        .doesNotContain(password)
        .doesNotContain("a-fresh-long-password");
  }

  @Test
  void deniedOrFailedRequestsAreNotAudited(CapturedOutput output) throws Exception {
    User plain = newUser("plainaud");
    String token = new OidcFlow(mvc).login(plain.getUsername(), PASSWORD).accessToken();
    String before = output.getAll();

    send(post("/api/v1/tenants"), token, "{\"slug\":\"nope-nope\",\"name\":\"No\"}");

    String added = output.getAll().substring(before.length());
    assertThat(added).doesNotContain("action=TENANT_CREATED");
  }
}
