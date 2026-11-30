package tech.toolkit.platform.audit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.jwt.JwtValidationException;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.stereotype.Component;

/** Records why a request was rejected as unauthenticated. Logs the reason code only. */
@Component
public class TokenRejectedListener {

  private static final Logger LOG = LoggerFactory.getLogger(TokenRejectedListener.class);

  public TokenRejectionReason onRejected(AuthenticationException exception) {
    TokenRejectionReason reason = classify(exception);
    LOG.warn("token rejected reason={}", reason.code());
    return reason;
  }

  static TokenRejectionReason classify(AuthenticationException exception) {
    if (!(exception instanceof InvalidBearerTokenException)) {
      return TokenRejectionReason.MISSING;
    }
    if (exception.getCause() instanceof JwtValidationException validation) {
      return validation.getErrors().stream()
          .findFirst()
          .map(e -> TokenRejectionReason.fromCode(e.getErrorCode()))
          .orElse(TokenRejectionReason.BAD_SIGNATURE);
    }
    return TokenRejectionReason.BAD_SIGNATURE;
  }
}
