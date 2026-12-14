package tech.toolkit.controlplane.tenantmanager.logging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.jayway.jsonpath.JsonPath;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.role.PlatformRole;
import tech.toolkit.controlplane.tenantmanager.role.RoleService;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.support.OidcFlow;
import tech.toolkit.controlplane.tenantmanager.support.TestKeys;

/**
 * Runs the whole sign-in / API story with our code and Spring Security at TRACE, then checks that
 * nothing secret reached the console: passwords, hashes, tokens, client secret or key material.
 * (The one-time authorization code and the session id are not asserted: Spring Security's
 * DefaultRedirectStrategy prints the redirect URL at DEBUG and the session repository logs the
 * session id at TRACE, so production must not enable DEBUG for org.springframework.security — see
 * AGENTS.md.)
 */
@ExtendWith(OutputCaptureExtension.class)
@TestPropertySource(
    properties = {
      "logging.level.tech.toolkit=TRACE",
      "logging.level.org.springframework.security=TRACE"
    })
class LogHygieneTest extends IntegrationTestBase {

  @Autowired MockMvc mvc;
  @Autowired RoleService roles;

  @Test
  void noSecretEverReachesTheLogs(CapturedOutput output) throws Exception {
    User admin = newUser("loghyg");
    roles.setRoles(admin.getId(), Set.of(PlatformRole.PLATFORM_ADMIN));

    // A failed login, then a real one, keeping the pieces we want to search for.
    String wrongPassword = "definitely-the-wrong-password";
    new OidcFlow(mvc).submitLogin(admin.getUsername(), wrongPassword);
    OidcFlow flow = new OidcFlow(mvc);
    String code = flow.loginAndGetCode(admin.getUsername(), PASSWORD);
    MvcResult exchanged = flow.exchange(code);
    OidcFlow.Tokens tokens = OidcFlow.parse(exchanged);
    flow.refresh(tokens.refreshToken());

    // API use, including creating a user with a password and resetting it.
    String newPassword = "created-through-the-api-1";
    String resetPassword = "reset-through-the-api-22";
    String name = "created-" + code.substring(0, 6).toLowerCase().replaceAll("[^a-z0-9]", "x");
    MvcResult created =
        mvc.perform(
                post("/api/v1/users")
                    .header("Authorization", "Bearer " + tokens.accessToken())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"username\":\""
                            + name
                            + "\",\"email\":\""
                            + name
                            + "@example.com\",\"displayName\":\"Logs\",\"password\":\""
                            + newPassword
                            + "\"}"))
            .andReturn();
    String createdId = JsonPath.read(created.getResponse().getContentAsString(), "$.id");
    mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(
                    "/api/v1/users/" + createdId + "/password")
                .header("Authorization", "Bearer " + tokens.accessToken())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"" + resetPassword + "\"}"))
        .andReturn();
    mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + tokens.accessToken()))
        .andReturn();

    String logs = output.getAll();
    assertThat(logs).as("the run produced detailed logs").contains("tenantmanager");

    String hash = userService.get(admin.getId()).getPasswordHash();
    String privateKeyBody = TestKeys.privatePem().lines().skip(1).findFirst().orElseThrow();
    assertThat(logs)
        .doesNotContain(PASSWORD)
        .doesNotContain(wrongPassword)
        .doesNotContain(newPassword)
        .doesNotContain(resetPassword)
        .doesNotContain(hash)
        .doesNotContain(tokens.accessToken())
        .doesNotContain(tokens.refreshToken())
        .doesNotContain(tokens.idToken())
        .doesNotContain(OidcFlow.CLIENT_SECRET)
        .doesNotContain(privateKeyBody);
  }
}
