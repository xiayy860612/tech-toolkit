package tech.toolkit.platform.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import ch.qos.logback.core.Appender;
import ch.qos.logback.core.read.ListAppender;
import com.nimbusds.jwt.JWTClaimsSet;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import tech.toolkit.platform.session.SessionStore;
import tech.toolkit.platform.support.TestJwtConfig;
import tech.toolkit.platform.support.TestSessions;
import tech.toolkit.platform.support.TestTokens;

/**
 * SC-007 / FR-021: across every outcome (accepted and each rejection kind) nothing logged, at any
 * level, contains a token or a claim value. Root is forced to DEBUG so the most verbose framework
 * output is covered.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestJwtConfig.class)
@TestPropertySource(
    properties = {
      "platform.oidc.issuer-uri=" + TestTokens.ISSUER,
      "platform.oidc.authorized-party=" + TestTokens.AUTHORIZED_PARTY
    })
class LogHygieneTest {

  private static final String EMAIL = "hygiene.probe@example.com";
  private static final String NAME = "Hygiene Probe";
  private static final String USERNAME = "hygiene-probe-user";

  @Autowired MockMvc mvc;
  @Autowired SessionStore store;

  private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
  private Logger root;
  private Level originalLevel;
  private final List<Appender<ILoggingEvent>> quieted = new ArrayList<>();

  @BeforeEach
  void attach() {
    root = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
    originalLevel = root.getLevel();
    root.setLevel(Level.TRACE);
    // capture verbosely, but keep the console quiet while the level is raised
    root.iteratorForAppenders().forEachRemaining(quieted::add);
    quieted.forEach(root::detachAppender);
    appender.start();
    root.addAppender(appender);
  }

  @AfterEach
  void detach() {
    root.detachAppender(appender);
    quieted.forEach(root::addAppender);
    quieted.clear();
    root.setLevel(originalLevel);
  }

  private JWTClaimsSet.Builder probeClaims() {
    return TestTokens.claims()
        .claim("email", EMAIL)
        .claim("name", NAME)
        .claim("preferred_username", USERNAME);
  }

  private void call(String authorization) throws Exception {
    var request = get("/api/v1/me");
    if (authorization != null) {
      request = request.header(HttpHeaders.AUTHORIZATION, authorization);
    }
    mvc.perform(request);
  }

  private String allCapturedText() {
    List<String> parts = new ArrayList<>();
    for (ILoggingEvent e : appender.list) {
      parts.add(e.getFormattedMessage());
      parts.add(e.getMessage());
      parts.add(String.valueOf(e.getMDCPropertyMap()));
      IThrowableProxy proxy = e.getThrowableProxy();
      if (proxy != null) {
        parts.add(ThrowableProxyUtil.asString(proxy));
      }
    }
    return String.join("\n", parts);
  }

  @Test
  void noLogOutputContainsTokensOrClaimValuesForAnyOutcome() throws Exception {
    String valid = TestTokens.token(probeClaims().build());
    String expired =
        TestTokens.token(
            new JWTClaimsSet.Builder(TestTokens.expiredClaims())
                .claim("email", EMAIL)
                .claim("name", NAME)
                .claim("preferred_username", USERNAME)
                .build());
    String badIssuer = TestTokens.token(probeClaims().issuer("https://evil.test/realms/x").build());
    String badAzp = TestTokens.token(probeClaims().claim("azp", "another-client").build());
    String badSignature = TestTokens.tokenSignedByStranger(probeClaims().build());
    String malformed = "eyJnot.a-real.jwt-at-all";

    List<String> tokens = List.of(valid, expired, badIssuer, badAzp, badSignature, malformed);

    List<String> sessionIds = new ArrayList<>();
    for (String token : tokens) {
      String id = TestSessions.withAccessToken(store, token);
      sessionIds.add(id);
      call("Session " + id);
    }
    call("Session unknown-session-id");
    call("Bearer " + valid); // wrong scheme
    call(null);

    String logs = allCapturedText();
    assertThat(appender.list).isNotEmpty();
    for (String token : tokens) {
      assertThat(logs).doesNotContain(token);
      // also no individual JWT segment (header / payload / signature)
      for (String segment : token.split("\\.")) {
        assertThat(logs).doesNotContain(segment);
      }
    }
    assertThat(logs).doesNotContain("eyJ");
    assertThat(logs).doesNotContain(EMAIL).doesNotContain(NAME).doesNotContain(USERNAME);
    assertThat(logs).doesNotContain("Bearer ").doesNotContain("Session ");
    for (String id : sessionIds) {
      assertThat(logs).doesNotContain(id);
    }
    assertThat(logs).doesNotContain("rt-secret").doesNotContain("idt-secret");
    assertThat(logs).doesNotContain("unknown-session-id");
  }
}
