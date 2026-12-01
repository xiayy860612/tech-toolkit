package tech.toolkit.platform.session;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Session lifetime. {@code PLATFORM_SESSION_IDLE} (default 30m) and {@code
 * PLATFORM_SESSION_ABSOLUTE} (default 8h).
 */
@ConfigurationProperties("platform.session")
public record SessionProperties(
    @DefaultValue("30m") Duration idle, @DefaultValue("8h") Duration absolute) {

  public SessionProperties {
    if (idle == null || idle.isZero() || idle.isNegative()) {
      throw new IllegalArgumentException("platform.session.idle must be positive");
    }
    if (absolute == null || absolute.isZero() || absolute.isNegative()) {
      throw new IllegalArgumentException("platform.session.absolute must be positive");
    }
  }
}
