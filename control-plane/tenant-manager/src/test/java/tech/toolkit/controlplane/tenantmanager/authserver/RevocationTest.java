package tech.toolkit.controlplane.tenantmanager.authserver;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.support.OidcFlow;
import tech.toolkit.controlplane.tenantmanager.support.OidcFlow.Tokens;

class RevocationTest extends IntegrationTestBase {

  @Autowired MockMvc mvc;

  @Test
  void refreshTokenRotatesAndOldOneStopsWorking() throws Exception {
    User user = newUser("rot");
    OidcFlow flow = new OidcFlow(mvc);
    Tokens first = flow.login(user.getUsername(), PASSWORD);

    MvcResult refreshed = flow.refresh(first.refreshToken());
    assertThat(refreshed.getResponse().getStatus()).isEqualTo(200);
    String newRefresh =
        JsonPath.read(refreshed.getResponse().getContentAsString(), "$.refresh_token");
    assertThat(newRefresh).isNotEqualTo(first.refreshToken());

    assertThat(flow.refresh(first.refreshToken()).getResponse().getStatus()).isEqualTo(400);
  }

  @Test
  void disablingAUserRevokesTheirRefreshTokensButNotOthers() throws Exception {
    User victim = newUser("victim");
    User bystander = newUser("bystander");
    OidcFlow victimFlow = new OidcFlow(mvc);
    OidcFlow bystanderFlow = new OidcFlow(mvc);
    Tokens victimTokens = victimFlow.login(victim.getUsername(), PASSWORD);
    Tokens bystanderTokens = bystanderFlow.login(bystander.getUsername(), PASSWORD);

    userService.setStatus(victim.getId(), UserStatus.DISABLED);

    MvcResult denied = victimFlow.refresh(victimTokens.refreshToken());
    assertThat(denied.getResponse().getStatus()).isEqualTo(400);
    assertThat(JsonPath.<String>read(denied.getResponse().getContentAsString(), "$.error"))
        .isEqualTo("invalid_grant");
    assertThat(bystanderFlow.refresh(bystanderTokens.refreshToken()).getResponse().getStatus())
        .isEqualTo(200);
  }

  @Test
  void resettingAPasswordRevokesRefreshTokens() throws Exception {
    User user = newUser("pwreset");
    OidcFlow flow = new OidcFlow(mvc);
    Tokens tokens = flow.login(user.getUsername(), PASSWORD);

    userService.resetPassword(user.getId(), "a-brand-new-password");

    assertThat(flow.refresh(tokens.refreshToken()).getResponse().getStatus()).isEqualTo(400);
    // The new password works for a fresh login.
    assertThat(new OidcFlow(mvc).login(user.getUsername(), "a-brand-new-password")).isNotNull();
  }

  @Test
  void aDisabledUserWithALiveLoginSessionIsSentBackToTheLoginPage() throws Exception {
    User user = newUser("sso-disabled");
    OidcFlow flow = new OidcFlow(mvc);
    flow.login(user.getUsername(), PASSWORD); // leaves an authenticated login session behind

    userService.setStatus(user.getId(), UserStatus.DISABLED);

    String location = flow.authorize().getResponse().getRedirectedUrl();
    assertThat(location).endsWith("/login").doesNotContain("code=");
  }

  @Test
  void anActiveUserWithALiveLoginSessionStillGetsACodeSilently() throws Exception {
    User user = newUser("sso-active");
    OidcFlow flow = new OidcFlow(mvc);
    flow.login(user.getUsername(), PASSWORD);

    String location = flow.authorize().getResponse().getRedirectedUrl();
    assertThat(location).startsWith(OidcFlow.REDIRECT_URI).contains("code=");
  }

  @Test
  void clientCanRevokeItsRefreshToken() throws Exception {
    User user = newUser("revoker");
    OidcFlow flow = new OidcFlow(mvc);
    Tokens tokens = flow.login(user.getUsername(), PASSWORD);

    assertThat(flow.revoke(tokens.refreshToken()).getResponse().getStatus()).isEqualTo(200);
    assertThat(flow.refresh(tokens.refreshToken()).getResponse().getStatus()).isEqualTo(400);
  }
}
