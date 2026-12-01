package tech.toolkit.platform.oidc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tech.toolkit.platform.session.SessionStore;
import tech.toolkit.platform.support.TestJwtConfig;
import tech.toolkit.platform.support.TestTokens;

@SpringBootTest
@AutoConfigureMockMvc
@Import({TestJwtConfig.class, OidcControllerTest.FakeIdpConfig.class})
@TestPropertySource(
    properties = {
      "platform.oidc.issuer-uri=" + TestTokens.ISSUER,
      "platform.oidc.authorized-party=" + TestTokens.AUTHORIZED_PARTY
    })
class OidcControllerTest {

  static final FakeIdpClient IDP = new FakeIdpClient();

  @TestConfiguration
  static class FakeIdpConfig {
    @Bean
    @Primary
    IdpClient fakeIdp() {
      return IDP;
    }
  }

  @Autowired MockMvc mvc;
  @Autowired SessionStore store;

  @BeforeEach
  void reset() {
    IDP.tokenFailure = null;
    IDP.metadataFailure = null;
    IDP.claims = null;
    IDP.tokens = new IdpTokens("at", "rt", "idt", 60);
  }

  private ResultActions postJson(String path, String json) throws Exception {
    return mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(json));
  }

  private String loginAttempt() throws Exception {
    String body =
        postJson("/api/v1/oidc/login", "{\"redirectUri\":\"http://localhost:3000/auth/callback\"}")
            .andExpect(status().isOk())
            .andExpect(
                jsonPath("$.authorizationUrl")
                    .value(org.hamcrest.Matchers.startsWith("https://idp.test/auth?")))
            .andReturn()
            .getResponse()
            .getContentAsString();
    return com.jayway.jsonpath.JsonPath.read(body, "$.attempt");
  }

  @Test
  void endpointsAreAnonymous() throws Exception {
    loginAttempt(); // no Authorization header, still 200
  }

  @Test
  void loginRejectsUnlistedRedirectAsProblemJson() throws Exception {
    postJson("/api/v1/oidc/login", "{\"redirectUri\":\"https://evil.test/cb\"}")
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(400));
  }

  @Test
  void loginMapsIdpDownTo502() throws Exception {
    IDP.metadataFailure = new OidcException(OidcException.Kind.UNAVAILABLE);
    postJson("/api/v1/oidc/login", "{\"redirectUri\":\"http://localhost:3000/auth/callback\"}")
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.status").value(502));
  }

  @Test
  void sessionIsCreatedAndHoldsTheTokensServerSide() throws Exception {
    String attempt = loginAttempt();
    Attempt a =
        new AttemptSealer("test-client-secret", java.time.Clock.systemUTC())
            .open(attempt)
            .orElseThrow();
    IDP.claims = new IdTokenClaims("user-1", a.nonce());
    String body =
        postJson(
                "/api/v1/oidc/session",
                "{\"attempt\":\"" + attempt + "\",\"code\":\"c\",\"state\":\"" + a.state() + "\"}")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sub").value("user-1"))
            .andExpect(jsonPath("$.sessionId").isNotEmpty())
            .andExpect(jsonPath("$.accessToken").doesNotExist())
            .andExpect(jsonPath("$.refreshToken").doesNotExist())
            .andExpect(jsonPath("$.idToken").doesNotExist())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String sessionId = com.jayway.jsonpath.JsonPath.read(body, "$.sessionId");
    org.assertj.core.api.Assertions.assertThat(store.find(sessionId).orElseThrow().accessToken())
        .isEqualTo("at");
  }

  @Test
  void sessionRejectsBadStateAndMalformedBody() throws Exception {
    String attempt = loginAttempt();
    postJson(
            "/api/v1/oidc/session",
            "{\"attempt\":\"" + attempt + "\",\"code\":\"c\",\"state\":\"nope\"}")
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
    postJson("/api/v1/oidc/session", "{}").andExpect(status().isBadRequest());
    postJson("/api/v1/oidc/session", "not json").andExpect(status().isBadRequest());
  }

  @Test
  void sessionMapsIdpDownTo502() throws Exception {
    String attempt = loginAttempt();
    Attempt a =
        new AttemptSealer("test-client-secret", java.time.Clock.systemUTC())
            .open(attempt)
            .orElseThrow();
    IDP.tokenFailure = new OidcException(OidcException.Kind.UNAVAILABLE);
    postJson(
            "/api/v1/oidc/session",
            "{\"attempt\":\"" + attempt + "\",\"code\":\"c\",\"state\":\"" + a.state() + "\"}")
        .andExpect(status().isBadGateway());
  }

  @Test
  void refreshAndTokenEndpointsNoLongerExist() throws Exception {
    postJson("/api/v1/oidc/refresh", "{\"refreshToken\":\"rt\"}").andExpect(status().isNotFound());
    postJson("/api/v1/oidc/token", "{}").andExpect(status().isNotFound());
  }

  private String newSession() throws Exception {
    String attempt = loginAttempt();
    Attempt a =
        new AttemptSealer("test-client-secret", java.time.Clock.systemUTC())
            .open(attempt)
            .orElseThrow();
    IDP.claims = new IdTokenClaims("user-1", a.nonce());
    String body =
        postJson(
                "/api/v1/oidc/session",
                "{\"attempt\":\"" + attempt + "\",\"code\":\"c\",\"state\":\"" + a.state() + "\"}")
            .andReturn()
            .getResponse()
            .getContentAsString();
    return com.jayway.jsonpath.JsonPath.read(body, "$.sessionId");
  }

  private ResultActions logout(String authorization, String uri) throws Exception {
    var req =
        post("/api/v1/oidc/logout")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"postLogoutRedirectUri\":\"" + uri + "\"}");
    if (authorization != null) req = req.header("Authorization", authorization);
    return mvc.perform(req);
  }

  @Test
  void logoutDestroysSessionAndReturnsEndSessionUrlWithIdTokenHint() throws Exception {
    String id = newSession();
    logout("Session " + id, "http://localhost:3000/")
        .andExpect(status().isOk())
        .andExpect(
            jsonPath("$.url").value(org.hamcrest.Matchers.startsWith("https://idp.test/logout?")))
        .andExpect(
            jsonPath("$.url").value(org.hamcrest.Matchers.containsString("id_token_hint=idt")));
    org.assertj.core.api.Assertions.assertThat(store.find(id)).isEmpty();
  }

  @Test
  void logoutWithUnknownSessionStillReturnsUrl() throws Exception {
    logout("Session never-existed", "http://localhost:3000/")
        .andExpect(status().isOk())
        .andExpect(
            jsonPath("$.url")
                .value(
                    org.hamcrest.Matchers.not(
                        org.hamcrest.Matchers.containsString("id_token_hint"))));
  }

  @Test
  void logoutRequiresSessionHeaderAndAllowListedUri() throws Exception {
    logout(null, "http://localhost:3000/").andExpect(status().isUnauthorized());
    logout("Bearer x", "http://localhost:3000/").andExpect(status().isUnauthorized());
    String id = newSession();
    logout("Session " + id, "https://evil.test/").andExpect(status().isBadRequest());
    org.assertj.core.api.Assertions.assertThat(store.find(id))
        .isPresent(); // not destroyed on bad request
  }
}
