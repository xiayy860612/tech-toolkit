package tech.toolkit.platform.oidc;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;
import tech.toolkit.platform.config.PlatformProperties;

/** OIDC confidential-client logic: login URL, code exchange, refresh, end-session URL. */
public class OidcClientService {

  static final Duration ATTEMPT_TTL = Duration.ofMinutes(10);

  private final IdpClient idp;
  private final AttemptSealer sealer;
  private final PlatformProperties props;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();

  public OidcClientService(
      IdpClient idp, AttemptSealer sealer, PlatformProperties props, Clock clock) {
    this.idp = idp;
    this.sealer = sealer;
    this.props = props;
    this.clock = clock;
  }

  public LoginStart startLogin(String redirectUri) {
    if (redirectUri == null || !props.allowedRedirectUris().contains(redirectUri)) {
      throw new OidcException(OidcException.Kind.BAD_REQUEST);
    }
    IdpMetadata meta = idp.metadata();
    Attempt attempt =
        new Attempt(
            randomToken(),
            randomToken(),
            randomToken(),
            redirectUri,
            clock.instant().plus(ATTEMPT_TTL));
    Map<String, String> q = new LinkedHashMap<>();
    q.put("response_type", "code");
    q.put("client_id", props.authorizedParty());
    q.put("redirect_uri", redirectUri);
    q.put("scope", "openid profile email");
    q.put("state", attempt.state());
    q.put("nonce", attempt.nonce());
    q.put("code_challenge", challenge(attempt.codeVerifier()));
    q.put("code_challenge_method", "S256");
    return new LoginStart(withQuery(meta.authorizationEndpoint(), q), sealer.seal(attempt));
  }

  public TokenSet exchange(String sealedAttempt, String code, String state) {
    Attempt attempt =
        sealer
            .open(sealedAttempt)
            .orElseThrow(() -> new OidcException(OidcException.Kind.BAD_REQUEST));
    if (isBlank(code) || isBlank(state) || !constantTimeEquals(state, attempt.state())) {
      throw new OidcException(OidcException.Kind.BAD_REQUEST);
    }
    Map<String, String> form = new LinkedHashMap<>();
    form.put("grant_type", "authorization_code");
    form.put("code", code);
    form.put("redirect_uri", attempt.redirectUri());
    form.put("code_verifier", attempt.codeVerifier());
    addClient(form);
    IdpTokens tokens;
    try {
      tokens = idp.token(form);
    } catch (OidcException e) {
      throw e.kind() == OidcException.Kind.REJECTED
          ? new OidcException(OidcException.Kind.BAD_REQUEST)
          : e;
    }
    IdTokenClaims claims = verifiedClaims(tokens.idToken());
    if (isBlank(claims.sub())
        || !constantTimeEquals(attempt.nonce(), String.valueOf(claims.nonce()))) {
      throw new OidcException(OidcException.Kind.BAD_REQUEST);
    }
    return new TokenSet(
        claims.sub(),
        tokens.accessToken(),
        tokens.refreshToken(),
        tokens.idToken(),
        tokens.expiresIn());
  }

  public TokenSet refresh(String refreshToken) {
    if (isBlank(refreshToken)) {
      throw new OidcException(OidcException.Kind.BAD_REQUEST);
    }
    Map<String, String> form = new LinkedHashMap<>();
    form.put("grant_type", "refresh_token");
    form.put("refresh_token", refreshToken);
    addClient(form);
    IdpTokens t = idp.token(form);
    return new TokenSet(null, t.accessToken(), t.refreshToken(), t.idToken(), t.expiresIn());
  }

  public String logoutUrl(String postLogoutRedirectUri, String idToken) {
    if (postLogoutRedirectUri == null
        || !props.allowedPostLogoutRedirectUris().contains(postLogoutRedirectUri)) {
      throw new OidcException(OidcException.Kind.BAD_REQUEST);
    }
    String endpoint = idp.metadata().endSessionEndpoint();
    if (isBlank(endpoint)) {
      throw new OidcException(OidcException.Kind.UNAVAILABLE);
    }
    Map<String, String> q = new LinkedHashMap<>();
    q.put("client_id", props.authorizedParty());
    q.put("post_logout_redirect_uri", postLogoutRedirectUri);
    if (!isBlank(idToken)) q.put("id_token_hint", idToken);
    return withQuery(endpoint, q);
  }

  private IdTokenClaims verifiedClaims(String idToken) {
    if (isBlank(idToken)) {
      throw new OidcException(OidcException.Kind.BAD_REQUEST);
    }
    try {
      return idp.verifyIdToken(idToken);
    } catch (OidcException e) {
      throw e.kind() == OidcException.Kind.REJECTED
          ? new OidcException(OidcException.Kind.BAD_REQUEST)
          : e;
    }
  }

  private void addClient(Map<String, String> form) {
    form.put("client_id", props.authorizedParty());
    form.put("client_secret", props.clientSecret());
  }

  private String randomToken() {
    byte[] b = new byte[32];
    random.nextBytes(b);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }

  private static String challenge(String verifier) {
    try {
      byte[] d =
          MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII));
      return Base64.getUrlEncoder().withoutPadding().encodeToString(d);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static String withQuery(String base, Map<String, String> q) {
    String query =
        q.entrySet().stream()
            .map(
                e ->
                    URLEncoder.encode(e.getKey(), StandardCharsets.UTF_8)
                        + "="
                        + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
            .collect(Collectors.joining("&"));
    return base + (base.contains("?") ? "&" : "?") + query;
  }

  private static boolean constantTimeEquals(String a, String b) {
    return MessageDigest.isEqual(
        a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
  }

  private static boolean isBlank(String s) {
    return s == null || s.isBlank();
  }
}
