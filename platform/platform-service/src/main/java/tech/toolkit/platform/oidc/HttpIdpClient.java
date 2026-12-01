package tech.toolkit.platform.oidc;

import com.nimbusds.jose.util.JSONObjectUtils;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.time.Duration;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import tech.toolkit.platform.config.PlatformProperties;

/** JDK-HTTP adapter for the IdP: discovery, token endpoint, id_token verification. */
public class HttpIdpClient implements IdpClient {

  private static final Duration TIMEOUT = Duration.ofSeconds(5);

  private final PlatformProperties props;
  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
  private volatile IdpMetadata cachedMetadata;
  private volatile JwtDecoder cachedDecoder;

  public HttpIdpClient(PlatformProperties props) {
    this.props = props;
  }

  @Override
  public IdpMetadata metadata() {
    IdpMetadata m = cachedMetadata;
    if (m != null) return m;
    String issuer = props.issuerUri().replaceAll("/+$", "");
    HttpResponse<String> res =
        send(
            HttpRequest.newBuilder(URI.create(issuer + "/.well-known/openid-configuration"))
                .timeout(TIMEOUT)
                .GET());
    if (res.statusCode() != 200) throw new OidcException(OidcException.Kind.UNAVAILABLE);
    try {
      Map<String, Object> json = JSONObjectUtils.parse(res.body());
      String auth = string(json, "authorization_endpoint");
      String token = string(json, "token_endpoint");
      String jwks = string(json, "jwks_uri");
      if (auth == null || token == null || jwks == null) {
        throw new OidcException(OidcException.Kind.UNAVAILABLE);
      }
      m = new IdpMetadata(auth, token, string(json, "end_session_endpoint"), jwks);
      cachedMetadata = m;
      return m;
    } catch (ParseException e) {
      throw new OidcException(OidcException.Kind.UNAVAILABLE);
    }
  }

  @Override
  public IdpTokens token(Map<String, String> form) {
    String body =
        form.entrySet().stream()
            .map(
                e ->
                    URLEncoder.encode(e.getKey(), StandardCharsets.UTF_8)
                        + "="
                        + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
            .collect(Collectors.joining("&"));
    HttpResponse<String> res =
        send(
            HttpRequest.newBuilder(URI.create(metadata().tokenEndpoint()))
                .timeout(TIMEOUT)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)));
    int status = res.statusCode();
    if (status >= 400 && status < 500) throw new OidcException(OidcException.Kind.REJECTED);
    if (status != 200) throw new OidcException(OidcException.Kind.UNAVAILABLE);
    try {
      Map<String, Object> json = JSONObjectUtils.parse(res.body());
      String access = string(json, "access_token");
      if (access == null) throw new OidcException(OidcException.Kind.UNAVAILABLE);
      Object exp = json.get("expires_in");
      long expiresIn = exp instanceof Number n ? n.longValue() : 60;
      return new IdpTokens(
          access, string(json, "refresh_token"), string(json, "id_token"), expiresIn);
    } catch (ParseException e) {
      throw new OidcException(OidcException.Kind.UNAVAILABLE);
    }
  }

  @Override
  public IdTokenClaims verifyIdToken(String idToken) {
    try {
      Jwt jwt = decoder().decode(idToken);
      return new IdTokenClaims(jwt.getSubject(), jwt.getClaimAsString("nonce"));
    } catch (BadJwtException e) {
      throw new OidcException(OidcException.Kind.REJECTED);
    } catch (JwtException e) {
      throw new OidcException(OidcException.Kind.UNAVAILABLE);
    }
  }

  private JwtDecoder decoder() {
    JwtDecoder d = cachedDecoder;
    if (d != null) return d;
    NimbusJwtDecoder nimbus = NimbusJwtDecoder.withJwkSetUri(metadata().jwksUri()).build();
    OAuth2TokenValidator<Jwt> audience =
        jwt ->
            jwt.getAudience() != null && jwt.getAudience().contains(props.authorizedParty())
                ? OAuth2TokenValidatorResult.success()
                : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "aud", null));
    nimbus.setJwtValidator(
        new DelegatingOAuth2TokenValidator<>(
            JwtValidators.createDefaultWithIssuer(props.issuerUri().replaceAll("/+$", "")),
            audience));
    cachedDecoder = nimbus;
    return nimbus;
  }

  private HttpResponse<String> send(HttpRequest.Builder request) {
    try {
      return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    } catch (IOException e) {
      throw new OidcException(OidcException.Kind.UNAVAILABLE);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new OidcException(OidcException.Kind.UNAVAILABLE);
    }
  }

  private static String string(Map<String, Object> json, String key) {
    return json.get(key) instanceof String s && !s.isBlank() ? s : null;
  }
}
