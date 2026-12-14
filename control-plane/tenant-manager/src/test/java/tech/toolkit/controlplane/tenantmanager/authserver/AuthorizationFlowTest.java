package tech.toolkit.controlplane.tenantmanager.authserver;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.jayway.jsonpath.PathNotFoundException;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.support.OidcFlow;
import tech.toolkit.controlplane.tenantmanager.support.OidcFlow.Tokens;
import tech.toolkit.controlplane.tenantmanager.support.TestKeys;

class AuthorizationFlowTest extends IntegrationTestBase {

  @Autowired MockMvc mvc;

  @Value("${tenant-manager.issuer-uri}")
  String issuer;

  private final JwtDecoder verifier = NimbusJwtDecoder.withPublicKey(TestKeys.publicKey()).build();

  @Test
  void passwordLoginIssuesSignedTokensForTheUserId() throws Exception {
    User user = newUser("alice");

    Tokens tokens = new OidcFlow(mvc).login(user.getUsername(), PASSWORD);

    Jwt access = verifier.decode(tokens.accessToken());
    assertThat(access.getSubject()).isEqualTo(user.getId().toString());
    assertThat(access.getIssuer().toString()).isEqualTo(issuer);
    assertThat(access.getAudience()).containsExactly("tenant-manager-api");
    assertThat(access.<List<String>>getClaim("platform_roles")).isEmpty();
    assertThat(Duration.between(access.getIssuedAt(), access.getExpiresAt()))
        .isEqualTo(Duration.ofMinutes(5));
    assertThat(tokens.refreshToken()).isNotBlank();
    assertThat(verifier.decode(tokens.idToken()).getAudience()).containsExactly(OidcFlow.CLIENT_ID);
  }

  @Test
  void emailLoginIsCaseInsensitive() throws Exception {
    User user = newUser("bob");

    Tokens tokens = new OidcFlow(mvc).login(user.getEmail().toUpperCase(), PASSWORD);

    assertThat(verifier.decode(tokens.accessToken()).getSubject())
        .isEqualTo(user.getId().toString());
  }

  @Test
  void wrongPasswordUnknownUserAndDisabledUserAreIndistinguishable() throws Exception {
    User active = newUser("carol");
    User disabled = newUser("dave");
    userService.setStatus(disabled.getId(), UserStatus.DISABLED);

    String wrongPassword = redirectAfterLogin(active.getUsername(), "not-the-password-at-all");
    String unknown = redirectAfterLogin("nobody-" + active.getUsername(), PASSWORD);
    String disabledUser = redirectAfterLogin(disabled.getUsername(), PASSWORD);

    assertThat(wrongPassword).isEqualTo("/login?error");
    assertThat(unknown).isEqualTo(wrongPassword);
    assertThat(disabledUser).isEqualTo(wrongPassword);
  }

  @Test
  void loginPageHasFormWithCsrfAndGenericErrorMessage() throws Exception {
    mvc.perform(get("/login"))
        .andExpect(status().isOk())
        .andExpect(header().string("X-Frame-Options", "DENY"));

    String page = mvc.perform(get("/login")).andReturn().getResponse().getContentAsString();
    assertThat(page)
        .contains("name=\"username\"", "name=\"password\"", "name=\"_csrf\"")
        .doesNotContain("用户名或密码错误");

    String errorPage =
        mvc.perform(get("/login").param("error", ""))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(errorPage).contains("用户名或密码错误");
  }

  @Test
  void unauthenticatedAuthorizeRedirectsToLogin() throws Exception {
    MvcResult result = new OidcFlow(mvc).authorize();

    assertThat(result.getResponse().getStatus()).isEqualTo(302);
    assertThat(result.getResponse().getRedirectedUrl()).endsWith("/login");
  }

  @Test
  void pkceIsRequired() throws Exception {
    User user = newUser("erin");
    OidcFlow flow = new OidcFlow(mvc);
    flow.authorize();
    flow.submitLogin(user.getUsername(), PASSWORD);

    MvcResult result = flow.authorizeWith(OidcFlow.REDIRECT_URI, false);

    assertThat(result.getResponse().getRedirectedUrl())
        .startsWith(OidcFlow.REDIRECT_URI)
        .contains("error=invalid_request");
  }

  @Test
  void unregisteredRedirectUriIsRejectedWithoutRedirect() throws Exception {
    MvcResult result = new OidcFlow(mvc).authorizeWith("http://evil.example/cb", true);

    assertThat(result.getResponse().getStatus()).isEqualTo(400);
    assertThat(result.getResponse().getRedirectedUrl()).isNull();
  }

  @Test
  void codeIsSingleUseAndBoundToTheVerifier() throws Exception {
    User user = newUser("frank");
    OidcFlow flow = new OidcFlow(mvc);
    String code = flow.loginAndGetCode(user.getUsername(), PASSWORD);

    MvcResult wrongVerifier = flow.exchange(code, "x".repeat(43));
    assertThat(wrongVerifier.getResponse().getStatus()).isEqualTo(400);

    OidcFlow other = new OidcFlow(mvc);
    String code2 = other.loginAndGetCode(user.getUsername(), PASSWORD);
    assertThat(other.exchange(code2).getResponse().getStatus()).isEqualTo(200);
    MvcResult reuse = other.exchange(code2);
    assertThat(reuse.getResponse().getStatus()).isEqualTo(400);
    assertThat(JsonPath.<String>read(reuse.getResponse().getContentAsString(), "$.error"))
        .isEqualTo("invalid_grant");
  }

  @Test
  void tokenEndpointRejectsWrongClientSecret() throws Exception {
    mvc.perform(
            post("/oauth2/token")
                .with(httpBasic(OidcFlow.CLIENT_ID, "wrong-secret"))
                .param("grant_type", "authorization_code")
                .param("code", "whatever"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void jwksPublishesOnlyThePublicHalfOfTheConfiguredKey() throws Exception {
    String body =
        mvc.perform(get("/oauth2/jwks"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    List<String> kids = JsonPath.read(body, "$.keys[*].kid");
    assertThat(kids)
        .containsExactly(PemKeys.rsaKey(TestKeys.privatePem(), TestKeys.publicPem()).getKeyID());
    assertThatThrownBy(() -> JsonPath.read(body, "$.keys[0].d"))
        .isInstanceOf(PathNotFoundException.class);
  }

  @Test
  void discoveryAdvertisesIssuerPkceAndLogout() throws Exception {
    String body =
        mvc.perform(get("/.well-known/openid-configuration").accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(JsonPath.<String>read(body, "$.issuer")).isEqualTo(issuer);
    assertThat(JsonPath.<String>read(body, "$.end_session_endpoint")).isNotBlank();
    assertThat(JsonPath.<List<String>>read(body, "$.code_challenge_methods_supported"))
        .contains("S256");
  }

  @Test
  void oidcLogoutEndsTheSessionAndOnlyRedirectsToRegisteredUris() throws Exception {
    User user = newUser("grace");
    OidcFlow flow = new OidcFlow(mvc);
    Tokens tokens = flow.login(user.getUsername(), PASSWORD);

    MvcResult bad =
        mvc.perform(
                get("/connect/logout")
                    .session(flow.session())
                    .queryParam("id_token_hint", tokens.idToken())
                    .queryParam("client_id", OidcFlow.CLIENT_ID)
                    .queryParam("post_logout_redirect_uri", "http://evil.example/"))
            .andReturn();
    assertThat(bad.getResponse().getStatus()).isEqualTo(400);

    MvcResult ok =
        mvc.perform(
                get("/connect/logout")
                    .session(flow.session())
                    .queryParam("id_token_hint", tokens.idToken())
                    .queryParam("client_id", OidcFlow.CLIENT_ID)
                    .queryParam("post_logout_redirect_uri", OidcFlow.POST_LOGOUT_URI)
                    .queryParam("state", "bye"))
            .andReturn();
    assertThat(ok.getResponse().getRedirectedUrl()).startsWith(OidcFlow.POST_LOGOUT_URI);
    assertThat(ok.getResponse().getRedirectedUrl()).contains("state=bye");

    MvcResult afterLogout = flow.authorize();
    assertThat(afterLogout.getResponse().getRedirectedUrl()).endsWith("/login");
  }

  private String redirectAfterLogin(String login, String password) throws Exception {
    return new OidcFlow(mvc).submitLogin(login, password).getResponse().getRedirectedUrl();
  }
}
