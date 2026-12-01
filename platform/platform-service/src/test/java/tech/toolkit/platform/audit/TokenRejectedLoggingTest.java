package tech.toolkit.platform.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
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

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestJwtConfig.class)
@TestPropertySource(
    properties = {
      "platform.oidc.issuer-uri=" + TestTokens.ISSUER,
      "platform.oidc.authorized-party=" + TestTokens.AUTHORIZED_PARTY
    })
class TokenRejectedLoggingTest {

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
    root.setLevel(Level.DEBUG);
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

  private List<String> rejectionMessages() {
    return appender.list.stream()
        .map(ILoggingEvent::getFormattedMessage)
        .filter(m -> m.contains("token rejected"))
        .toList();
  }

  private void assertLoggedOnlyReason(String token, String reason) throws Exception {
    String id = TestSessions.withAccessToken(store, token);
    mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Session " + id));
    assertThat(rejectionMessages()).containsExactly("token rejected reason=" + reason);
    assertNoLogContains(token);
    assertNoLogContains(id);
  }

  private void assertNoLogContains(String secret) {
    for (ILoggingEvent e : appender.list) {
      assertThat(e.getFormattedMessage()).doesNotContain(secret);
      assertThat(e.getThrowableProxy() == null ? "" : e.getThrowableProxy().getMessage())
          .doesNotContain(secret);
    }
  }

  @Test
  void expired() throws Exception {
    assertLoggedOnlyReason(TestTokens.token(TestTokens.expiredClaims()), "expired");
  }

  @Test
  void badIssuer() throws Exception {
    JWTClaimsSet claims = TestTokens.claims().issuer("https://evil.test/realms/master").build();
    assertLoggedOnlyReason(TestTokens.token(claims), "bad_issuer");
  }

  @Test
  void badAzp() throws Exception {
    JWTClaimsSet claims = TestTokens.claims().claim("azp", "another-client").build();
    assertLoggedOnlyReason(TestTokens.token(claims), "bad_azp");
  }

  @Test
  void badSignature() throws Exception {
    assertLoggedOnlyReason(
        TestTokens.tokenSignedByStranger(TestTokens.claims().build()), "bad_signature");
  }

  @Test
  void missing() throws Exception {
    mvc.perform(get("/api/v1/me"));
    assertThat(rejectionMessages()).containsExactly("token rejected reason=missing");
  }

  @Test
  void unknownSession() throws Exception {
    mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Session no-such-session"));
    assertThat(rejectionMessages()).containsExactly("token rejected reason=session");
    assertNoLogContains("no-such-session");
  }

  @Test
  void acceptedSessionLogsNothingAboutRejection() throws Exception {
    String id = TestSessions.withAccessToken(store, TestTokens.valid());
    mvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Session " + id));
    assertThat(rejectionMessages()).isEmpty();
  }

  @Test
  void reasonCodesMatchTheSpecifiedEnumeration() {
    assertThat(TokenRejectionReason.values())
        .extracting(TokenRejectionReason::code)
        .containsExactlyInAnyOrder(
            "expired", "bad_issuer", "bad_azp", "bad_signature", "missing", "session");
    assertThat(TokenRejectionReason.fromCode("bad_azp")).isEqualTo(TokenRejectionReason.BAD_AZP);
    assertThat(TokenRejectionReason.fromCode("something_else"))
        .isEqualTo(TokenRejectionReason.BAD_SIGNATURE);
  }
}
