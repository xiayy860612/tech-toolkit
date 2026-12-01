package tech.toolkit.platform.session;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class SessionPropertiesTest {

  @EnableConfigurationProperties(SessionProperties.class)
  static class Config {}

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner().withUserConfiguration(Config.class);

  @Test
  void defaultsAreThirtyMinutesIdleAndEightHoursAbsolute() {
    runner.run(
        ctx -> {
          SessionProperties p = ctx.getBean(SessionProperties.class);
          assertThat(p.idle()).isEqualTo(Duration.ofMinutes(30));
          assertThat(p.absolute()).isEqualTo(Duration.ofHours(8));
        });
  }

  @Test
  void bindsShortFormDurations() {
    runner
        .withPropertyValues("platform.session.idle=5m", "platform.session.absolute=2h")
        .run(
            ctx -> {
              assertThat(ctx.getBean(SessionProperties.class).idle())
                  .isEqualTo(Duration.ofMinutes(5));
              assertThat(ctx.getBean(SessionProperties.class).absolute())
                  .isEqualTo(Duration.ofHours(2));
            });
  }

  @Test
  void rejectsNonPositiveDurations() {
    assertThatThrownBy(() -> new SessionProperties(Duration.ZERO, Duration.ofHours(1)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new SessionProperties(Duration.ofMinutes(1), Duration.ofSeconds(-1)))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
