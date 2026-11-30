package tech.toolkit.platform.config;

import java.util.function.Supplier;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

/**
 * Builds the real decoder on first use, so startup does not depend on the issuer being reachable. A
 * failed build is not cached: the next request tries again.
 */
final class LazyJwtDecoder implements JwtDecoder {

  private final Supplier<JwtDecoder> factory;
  private volatile JwtDecoder delegate;

  LazyJwtDecoder(Supplier<JwtDecoder> factory) {
    this.factory = factory;
  }

  @Override
  public Jwt decode(String token) throws JwtException {
    return delegate().decode(token);
  }

  private JwtDecoder delegate() {
    JwtDecoder current = delegate;
    if (current == null) {
      synchronized (this) {
        current = delegate;
        if (current == null) {
          try {
            current = factory.get();
          } catch (IllegalArgumentException e) {
            // issuer discovery failed; do not leak the cause (it may carry URLs) to the caller
            throw new JwtException("Unable to obtain signing keys from the issuer");
          }
          delegate = current;
        }
      }
    }
    return current;
  }
}
