package tech.toolkit.platform.oidc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.util.UriComponentsBuilder;
import tech.toolkit.platform.config.PlatformProperties;

class OidcClientServiceTest {

  private static final String CALLBACK = "http://localhost:3000/auth/callback";
  private static final String HOME = "http://localhost:3000/";

  private final Clock clock = Clock.fixed(Instant.parse("2026-12-01T00:00:00Z"), ZoneOffset.UTC);
  private final PlatformProperties props =
      new PlatformProperties(
          "https://idp.test/realms/x",
          "s2u2m-platform",
          "the-secret",
          List.of(CALLBACK),
          List.of(HOME));
  private final AttemptSealer sealer = new AttemptSealer("the-secret", clock);
  private FakeIdpClient idp;
  private OidcClientService service;

  @BeforeEach
  void setUp() {
    idp = new FakeIdpClient();
    service = new OidcClientService(idp, sealer, props, clock);
  }

  private static Map<String, String> query(String url) {
    return UriComponentsBuilder.fromUri(URI.create(url))
        .build()
        .getQueryParams()
        .toSingleValueMap();
  }

  private Attempt open(LoginStart s) {
    return sealer.open(s.attempt()).orElseThrow();
  }

  @Test
  void startLoginBuildsAuthorizationUrlWithPkce() throws Exception {
    LoginStart s = service.startLogin(CALLBACK);
    Attempt a = open(s);

    assertThat(s.authorizationUrl()).startsWith("https://idp.test/auth?");
    Map<String, String> q = query(s.authorizationUrl());
    assertThat(q)
        .containsEntry("response_type", "code")
        .containsEntry("client_id", "s2u2m-platform")
        .containsEntry("state", a.state())
        .containsEntry("nonce", a.nonce())
        .containsEntry("code_challenge_method", "S256");
    assertThat(java.net.URLDecoder.decode(q.get("redirect_uri"), StandardCharsets.UTF_8))
        .isEqualTo(CALLBACK);
    assertThat(q.get("scope")).contains("openid");
    byte[] digest =
        MessageDigest.getInstance("SHA-256")
            .digest(a.codeVerifier().getBytes(StandardCharsets.US_ASCII));
    assertThat(q.get("code_challenge"))
        .isEqualTo(Base64.getUrlEncoder().withoutPadding().encodeToString(digest));
    assertThat(a.expiresAt()).isAfter(clock.instant());
  }

  @Test
  void startLoginIsRandomPerCall() {
    assertThat(open(service.startLogin(CALLBACK)).state())
        .isNotEqualTo(open(service.startLogin(CALLBACK)).state());
  }

  @Test
  void startLoginRejectsRedirectOutsideAllowList() {
    assertThatThrownBy(() -> service.startLogin("https://evil.test/cb"))
        .isInstanceOf(OidcException.class)
        .extracting("kind")
        .isEqualTo(OidcException.Kind.BAD_REQUEST);
    assertThatThrownBy(() -> service.startLogin(null)).isInstanceOf(OidcException.class);
  }

  @Test
  void startLoginPropagatesIdpUnavailable() {
    idp.metadataFailure = new OidcException(OidcException.Kind.UNAVAILABLE);
    assertThatThrownBy(() -> service.startLogin(CALLBACK))
        .extracting("kind")
        .isEqualTo(OidcException.Kind.UNAVAILABLE);
  }

  @Test
  void exchangePostsCodeVerifierAndSecretAndReturnsTokens() {
    LoginStart s = service.startLogin(CALLBACK);
    Attempt a = open(s);
    idp.claims = new IdTokenClaims("user-1", a.nonce());

    TokenSet t = service.exchange(s.attempt(), "the-code", a.state());

    assertThat(t.sub()).isEqualTo("user-1");
    assertThat(t.accessToken()).isEqualTo("at");
    assertThat(t.refreshToken()).isEqualTo("rt");
    assertThat(t.idToken()).isEqualTo("idt");
    assertThat(t.expiresIn()).isEqualTo(60);
    assertThat(idp.lastForm)
        .containsEntry("grant_type", "authorization_code")
        .containsEntry("code", "the-code")
        .containsEntry("redirect_uri", CALLBACK)
        .containsEntry("code_verifier", a.codeVerifier())
        .containsEntry("client_id", "s2u2m-platform")
        .containsEntry("client_secret", "the-secret");
  }

  @Test
  void exchangeRejectsBadAttemptOrState() {
    LoginStart s = service.startLogin(CALLBACK);
    assertBadRequest(() -> service.exchange("garbage", "c", "x"));
    assertBadRequest(() -> service.exchange(s.attempt(), "c", "wrong-state"));
    assertBadRequest(() -> service.exchange(s.attempt(), "", open(s).state()));
    assertBadRequest(() -> service.exchange(s.attempt(), "c", null));
  }

  @Test
  void exchangeRejectsExpiredAttempt() {
    String sealed =
        sealer.seal(new Attempt("s", "n", "v", CALLBACK, clock.instant().minusSeconds(1)));
    assertBadRequest(() -> service.exchange(sealed, "c", "s"));
  }

  @Test
  void exchangeMapsIdpRejectionToBadRequest() {
    LoginStart s = service.startLogin(CALLBACK);
    idp.tokenFailure = new OidcException(OidcException.Kind.REJECTED);
    assertBadRequest(() -> service.exchange(s.attempt(), "c", open(s).state()));
  }

  @Test
  void exchangePropagatesUnavailable() {
    LoginStart s = service.startLogin(CALLBACK);
    idp.tokenFailure = new OidcException(OidcException.Kind.UNAVAILABLE);
    assertThatThrownBy(() -> service.exchange(s.attempt(), "c", open(s).state()))
        .extracting("kind")
        .isEqualTo(OidcException.Kind.UNAVAILABLE);
  }

  @Test
  void exchangeRequiresValidIdTokenWithMatchingNonce() {
    LoginStart s = service.startLogin(CALLBACK);
    String state = open(s).state();

    idp.claims = new IdTokenClaims("u", "other-nonce");
    assertBadRequest(() -> service.exchange(s.attempt(), "c", state));

    idp.claims = new IdTokenClaims(" ", open(s).nonce());
    assertBadRequest(() -> service.exchange(s.attempt(), "c", state));

    idp.claims = null; // verifier rejects the token
    assertBadRequest(() -> service.exchange(s.attempt(), "c", state));

    idp.claims = new IdTokenClaims("u", open(s).nonce());
    idp.tokens = new IdpTokens("at", "rt", null, 60); // id_token missing
    assertBadRequest(() -> service.exchange(s.attempt(), "c", state));
  }

  @Test
  void refreshReturnsNewTokensWithoutSub() {
    idp.tokens = new IdpTokens("at2", "rt2", "idt2", 30);
    TokenSet t = service.refresh("old-rt");
    assertThat(t.accessToken()).isEqualTo("at2");
    assertThat(t.sub()).isNull();
    assertThat(idp.lastForm)
        .containsEntry("grant_type", "refresh_token")
        .containsEntry("refresh_token", "old-rt")
        .containsEntry("client_id", "s2u2m-platform")
        .containsEntry("client_secret", "the-secret");
  }

  @Test
  void refreshKeepsRejectedAndUnavailableDistinct() {
    idp.tokenFailure = new OidcException(OidcException.Kind.REJECTED);
    assertThatThrownBy(() -> service.refresh("rt"))
        .extracting("kind")
        .isEqualTo(OidcException.Kind.REJECTED);
    idp.tokenFailure = new OidcException(OidcException.Kind.UNAVAILABLE);
    assertThatThrownBy(() -> service.refresh("rt"))
        .extracting("kind")
        .isEqualTo(OidcException.Kind.UNAVAILABLE);
    assertBadRequest(() -> service.refresh(" "));
  }

  @Test
  void logoutUrlUsesEndSessionEndpointAndAllowList() {
    String url = service.logoutUrl(HOME, "idt");
    Map<String, String> q = query(url);
    assertThat(url).startsWith("https://idp.test/logout?");
    assertThat(q)
        .containsEntry("client_id", "s2u2m-platform")
        .containsEntry("id_token_hint", "idt");
    assertThat(
            java.net.URLDecoder.decode(q.get("post_logout_redirect_uri"), StandardCharsets.UTF_8))
        .isEqualTo(HOME);
    assertThat(query(service.logoutUrl(HOME, null))).doesNotContainKey("id_token_hint");
    assertBadRequest(() -> service.logoutUrl("https://evil.test/", null));
  }

  @Test
  void logoutUrlWithoutEndSessionEndpointIsUnavailable() {
    idp.metadata = new IdpMetadata("https://idp.test/auth", "https://idp.test/token", null, "j");
    assertThatThrownBy(() -> service.logoutUrl(HOME, null))
        .extracting("kind")
        .isEqualTo(OidcException.Kind.UNAVAILABLE);
  }

  @Test
  void tokenSetToStringIsRedacted() {
    assertThat(new TokenSet("sub-x", "at-x", "rt-x", "idt-x", 1).toString())
        .doesNotContain("sub-x")
        .doesNotContain("at-x")
        .doesNotContain("rt-x")
        .doesNotContain("idt-x");
  }

  private static void assertBadRequest(org.assertj.core.api.ThrowableAssert.ThrowingCallable c) {
    assertThatThrownBy(c)
        .isInstanceOf(OidcException.class)
        .extracting("kind")
        .isEqualTo(OidcException.Kind.BAD_REQUEST);
  }
}
