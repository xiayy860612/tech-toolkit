package tech.toolkit.platform.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.nimbusds.jwt.JWTClaimsSet;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tech.toolkit.platform.session.SessionStore;
import tech.toolkit.platform.support.TestJwtConfig;
import tech.toolkit.platform.support.TestSessions;
import tech.toolkit.platform.support.TestTokens;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestJwtConfig.class)
@TestPropertySource(
    properties = {
      "platform.oidc.issuer-uri=" + TestTokens.ISSUER,
      "platform.oidc.authorized-party=" + TestTokens.AUTHORIZED_PARTY
    })
class TokenValidationTest {

  @Autowired MockMvc mvc;
  @Autowired SessionStore store;

  /** Calls /me with a session whose stored access token is {@code token}. */
  private ResultActions call(String token) throws Exception {
    String id = TestSessions.withAccessToken(store, token);
    return mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Session " + id));
  }

  private void assertUnauthorized(ResultActions result) throws Exception {
    result
        .andExpect(status().isUnauthorized())
        .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Session"))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(401))
        .andExpect(jsonPath("$.title").isNotEmpty())
        .andExpect(jsonPath("$.type").isNotEmpty());
  }

  @Test
  void validSessionIsAccepted() throws Exception {
    call(TestTokens.valid())
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.sub").value("user-1"));
  }

  @Test
  void expiredTokenIsRejected() throws Exception {
    assertUnauthorized(call(TestTokens.token(TestTokens.expiredClaims())));
  }

  @Test
  void notYetValidTokenIsRejected() throws Exception {
    JWTClaimsSet claims =
        TestTokens.claims()
            .notBeforeTime(Date.from(Instant.now().plus(Duration.ofHours(1))))
            .build();
    assertUnauthorized(call(TestTokens.token(claims)));
  }

  @Test
  void wrongIssuerIsRejected() throws Exception {
    JWTClaimsSet claims = TestTokens.claims().issuer("https://evil.test/realms/master").build();
    assertUnauthorized(call(TestTokens.token(claims)));
  }

  @Test
  void missingIssuerIsRejected() throws Exception {
    JWTClaimsSet claims =
        new JWTClaimsSet.Builder()
            .subject("user-1")
            .claim("azp", TestTokens.AUTHORIZED_PARTY)
            .expirationTime(Date.from(Instant.now().plus(Duration.ofMinutes(5))))
            .build();
    assertUnauthorized(call(TestTokens.token(claims)));
  }

  @Test
  void wrongAuthorizedPartyIsRejected() throws Exception {
    JWTClaimsSet claims = TestTokens.claims().claim("azp", "another-client").build();
    assertUnauthorized(call(TestTokens.token(claims)));
  }

  @Test
  void missingAuthorizedPartyIsRejected() throws Exception {
    JWTClaimsSet claims = TestTokens.claims().claim("azp", null).build();
    assertUnauthorized(call(TestTokens.token(claims)));
  }

  @Test
  void badSignatureIsRejected() throws Exception {
    assertUnauthorized(call(TestTokens.tokenSignedByStranger(TestTokens.claims().build())));
  }

  @Test
  void garbageTokenIsRejected() throws Exception {
    assertUnauthorized(call("not-a-jwt"));
  }

  @Test
  void missingTokenIsRejected() throws Exception {
    assertUnauthorized(mvc.perform(get("/api/v1/me")));
  }

  @Test
  void bearerAndOtherSchemesAreNotAccepted() throws Exception {
    assertUnauthorized(
        mvc.perform(
            get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + TestTokens.valid())));
    assertUnauthorized(
        mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Basic abc")));
  }

  @Test
  void unknownSessionIdIsRejected() throws Exception {
    assertUnauthorized(
        mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Session does-not-exist")));
  }

  @Test
  void sessionWithRejectedAccessTokenIsDestroyed() throws Exception {
    String id = TestSessions.withAccessToken(store, "not-a-jwt");
    mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Session " + id))
        .andExpect(status().isUnauthorized());
    org.assertj.core.api.Assertions.assertThat(store.find(id)).isEmpty();
  }

  @Test
  void healthNeedsNoTokenAndExposesOnlyStatus() throws Exception {
    mvc.perform(get("/actuator/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("UP"))
        .andExpect(jsonPath("$.components").doesNotExist())
        .andExpect(jsonPath("$.details").doesNotExist());
  }

  @Test
  void otherActuatorEndpointsAreNotExposed() throws Exception {
    mvc.perform(
            get("/actuator/env")
                .header(
                    HttpHeaders.AUTHORIZATION,
                    "Session " + TestSessions.withAccessToken(store, TestTokens.valid())))
        .andExpect(status().isNotFound());
    mvc.perform(get("/actuator/env")).andExpect(status().isUnauthorized());
  }
}
