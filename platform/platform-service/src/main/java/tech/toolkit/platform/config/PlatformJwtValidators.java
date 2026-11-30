package tech.toolkit.platform.config;

import java.time.Duration;
import java.util.Objects;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import tech.toolkit.platform.audit.TokenRejectionReason;

/**
 * Claim rules for Platform tokens: {@code iss}, {@code exp}/{@code nbf} and {@code azp}. Each
 * failure carries the {@link TokenRejectionReason} code so it can be logged without the token.
 */
public final class PlatformJwtValidators {

  private static final Duration CLOCK_SKEW = Duration.ofSeconds(30);

  private PlatformJwtValidators() {}

  public static OAuth2TokenValidator<Jwt> create(PlatformProperties properties) {
    return new DelegatingOAuth2TokenValidator<>(
        timestamp(),
        claimEquals("iss", TokenRejectionReason.BAD_ISSUER, properties.issuerUri()),
        claimEquals("azp", TokenRejectionReason.BAD_AZP, properties.authorizedParty()));
  }

  private static OAuth2TokenValidator<Jwt> timestamp() {
    JwtTimestampValidator delegate = new JwtTimestampValidator(CLOCK_SKEW);
    return jwt ->
        delegate.validate(jwt).hasErrors()
            ? failure(TokenRejectionReason.EXPIRED, "token is expired or not yet valid")
            : OAuth2TokenValidatorResult.success();
  }

  private static OAuth2TokenValidator<Jwt> claimEquals(
      String claim, TokenRejectionReason reason, String expected) {
    return jwt ->
        Objects.equals(expected, claimAsString(jwt, claim))
            ? OAuth2TokenValidatorResult.success()
            : failure(reason, "claim " + claim + " is not accepted");
  }

  private static String claimAsString(Jwt jwt, String claim) {
    Object value = jwt.getClaims().get(claim);
    return value == null ? null : value.toString();
  }

  private static OAuth2TokenValidatorResult failure(TokenRejectionReason reason, String message) {
    return OAuth2TokenValidatorResult.failure(new OAuth2Error(reason.code(), message, null));
  }
}
