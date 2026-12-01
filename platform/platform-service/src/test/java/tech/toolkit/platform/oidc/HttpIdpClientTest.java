package tech.toolkit.platform.oidc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jwt.JWTClaimsSet;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tech.toolkit.platform.config.PlatformProperties;
import tech.toolkit.platform.support.TestTokens;

/** Exercises the real HTTP adapter against a local stub IdP (no Keycloak). */
class HttpIdpClientTest {

  private HttpServer server;
  private String issuer;
  private final AtomicInteger discoveryHits = new AtomicInteger();
  private final AtomicInteger tokenStatus = new AtomicInteger(200);
  private final AtomicReference<String> tokenBody = new AtomicReference<>();
  private final AtomicReference<String> lastTokenRequest = new AtomicReference<>();
  private final AtomicReference<String> discoveryOverride = new AtomicReference<>();
  private volatile int discoveryStatus = 200;
  private HttpIdpClient client;

  @BeforeEach
  void start() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    String base = "http://127.0.0.1:" + server.getAddress().getPort();
    issuer = base + "/realms/x";
    server.createContext(
        "/realms/x/.well-known/openid-configuration",
        ex -> {
          discoveryHits.incrementAndGet();
          String body =
              discoveryOverride.get() != null
                  ? discoveryOverride.get()
                  : "{\"issuer\":\""
                      + issuer
                      + "\",\"authorization_endpoint\":\""
                      + base
                      + "/auth\",\"token_endpoint\":\""
                      + base
                      + "/token\",\"end_session_endpoint\":\""
                      + base
                      + "/logout\",\"jwks_uri\":\""
                      + base
                      + "/jwks\"}";
          reply(ex, discoveryStatus, body);
        });
    server.createContext(
        "/token",
        ex -> {
          lastTokenRequest.set(
              new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          reply(ex, tokenStatus.get(), tokenBody.get());
        });
    server.createContext(
        "/jwks", ex -> reply(ex, 200, new JWKSet(TestTokens.trustedPublicKey()).toString()));
    server.start();
    tokenBody.set(
        "{\"access_token\":\"at\",\"refresh_token\":\"rt\",\"id_token\":\"idt\",\"expires_in\":120}");
    client = newClient();
  }

  private HttpIdpClient newClient() {
    return new HttpIdpClient(
        new PlatformProperties(
            issuer, "s2u2m-platform", "sec", List.of("http://x/cb"), List.of("http://x/")));
  }

  @AfterEach
  void stop() {
    server.stop(0);
  }

  private static void reply(com.sun.net.httpserver.HttpExchange ex, int status, String body)
      throws IOException {
    byte[] bytes = (body == null ? "" : body).getBytes(StandardCharsets.UTF_8);
    ex.getResponseHeaders().add("Content-Type", "application/json");
    ex.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
    if (bytes.length > 0) ex.getResponseBody().write(bytes);
    ex.close();
  }

  @Test
  void discoversAndCachesMetadata() {
    IdpMetadata m = client.metadata();
    assertThat(m.authorizationEndpoint()).endsWith("/auth");
    assertThat(m.tokenEndpoint()).endsWith("/token");
    assertThat(m.endSessionEndpoint()).endsWith("/logout");
    assertThat(m.jwksUri()).endsWith("/jwks");
    client.metadata();
    assertThat(discoveryHits).hasValue(1);
  }

  @Test
  void discoveryFailureIsUnavailableAndNotCached() {
    discoveryStatus = 503;
    assertKind(() -> client.metadata(), OidcException.Kind.UNAVAILABLE);
    discoveryStatus = 200;
    assertThat(client.metadata().tokenEndpoint()).endsWith("/token");
    assertThat(discoveryHits).hasValue(2);
  }

  @Test
  void incompleteDiscoveryDocumentIsUnavailable() {
    discoveryOverride.set("{\"authorization_endpoint\":\"http://x/a\"}");
    assertKind(() -> client.metadata(), OidcException.Kind.UNAVAILABLE);
    discoveryOverride.set("not json");
    assertKind(() -> client.metadata(), OidcException.Kind.UNAVAILABLE);
  }

  @Test
  void unreachableIdpIsUnavailable() {
    server.stop(0);
    assertKind(() -> client.metadata(), OidcException.Kind.UNAVAILABLE);
  }

  @Test
  void postsFormAndParsesTokens() {
    IdpTokens t = client.token(Map.of("grant_type", "refresh_token", "refresh_token", "a b&c"));
    assertThat(t).isEqualTo(new IdpTokens("at", "rt", "idt", 120));
    assertThat(lastTokenRequest.get()).contains("grant_type=refresh_token").contains("a+b%26c");
  }

  @Test
  void tokenResponseWithoutExpiresDefaultsTo60() {
    tokenBody.set("{\"access_token\":\"at\"}");
    IdpTokens t = client.token(Map.of("grant_type", "x"));
    assertThat(t.expiresIn()).isEqualTo(60);
    assertThat(t.refreshToken()).isNull();
  }

  @Test
  void clientErrorsAreRejectedServerErrorsUnavailable() {
    tokenStatus.set(400);
    tokenBody.set("{\"error\":\"invalid_grant\"}");
    assertKind(() -> client.token(Map.of("a", "b")), OidcException.Kind.REJECTED);
    tokenStatus.set(401);
    assertKind(() -> client.token(Map.of("a", "b")), OidcException.Kind.REJECTED);
    tokenStatus.set(500);
    assertKind(() -> client.token(Map.of("a", "b")), OidcException.Kind.UNAVAILABLE);
    tokenStatus.set(200);
    tokenBody.set("{}"); // success status but no access_token
    assertKind(() -> client.token(Map.of("a", "b")), OidcException.Kind.UNAVAILABLE);
  }

  private String idToken(JWTClaimsSet.Builder b) {
    return TestTokens.token(b.build());
  }

  private JWTClaimsSet.Builder good() {
    return new JWTClaimsSet.Builder()
        .issuer(issuer)
        .subject("user-1")
        .audience("s2u2m-platform")
        .claim("nonce", "n1")
        .issueTime(new Date())
        .expirationTime(Date.from(Instant.now().plus(Duration.ofMinutes(5))));
  }

  @Test
  void verifiesIdTokenAndExtractsSubAndNonce() {
    IdTokenClaims c = client.verifyIdToken(idToken(good()));
    assertThat(c).isEqualTo(new IdTokenClaims("user-1", "n1"));
  }

  @Test
  void rejectsBadIdTokens() {
    assertKind(
        () -> client.verifyIdToken(TestTokens.tokenSignedByStranger(good().build())),
        OidcException.Kind.REJECTED);
    assertKind(
        () -> client.verifyIdToken(idToken(good().issuer("https://other/"))),
        OidcException.Kind.REJECTED);
    assertKind(
        () -> client.verifyIdToken(idToken(good().audience("someone-else"))),
        OidcException.Kind.REJECTED);
    assertKind(
        () ->
            client.verifyIdToken(
                idToken(good().expirationTime(Date.from(Instant.now().minusSeconds(600))))),
        OidcException.Kind.REJECTED);
    assertKind(() -> client.verifyIdToken("garbage"), OidcException.Kind.REJECTED);
  }

  private static void assertKind(
      org.assertj.core.api.ThrowableAssert.ThrowingCallable c, OidcException.Kind kind) {
    assertThatThrownBy(c).isInstanceOf(OidcException.class).extracting("kind").isEqualTo(kind);
  }
}
