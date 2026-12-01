package tech.toolkit.platform.audit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.oauth2.jwt.JwtValidationException;
import org.springframework.stereotype.Component;

/** Records why a request was rejected as unauthenticated. Logs the reason code only. */
@Component
public class TokenRejectedListener {

  private static final Logger LOG = LoggerFactory.getLogger(TokenRejectedListener.class);

  public TokenRejectionReason onRejected(TokenRejectionReason reason) {
    LOG.warn("token rejected reason={}", reason.code());
    return reason;
  }

  /**
   * Reason for an access token that failed validation; malformed or unverifiable → bad signature.
   */
  public static TokenRejectionReason classify(Throwable failure) {
    if (failure instanceof JwtValidationException validation) {
      return validation.getErrors().stream()
          .findFirst()
          .map(e -> TokenRejectionReason.fromCode(e.getErrorCode()))
          .orElse(TokenRejectionReason.BAD_SIGNATURE);
    }
    return TokenRejectionReason.BAD_SIGNATURE;
  }
}
