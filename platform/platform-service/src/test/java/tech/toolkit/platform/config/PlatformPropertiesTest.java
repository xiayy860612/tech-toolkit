package tech.toolkit.platform.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class PlatformPropertiesTest {

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner().withUserConfiguration(Config.class);

  @EnableConfigurationProperties(PlatformProperties.class)
  static class Config {}

  @Test
  void bindsIssuerAndAuthorizedParty() {
    runner
        .withPropertyValues(
            "platform.oidc.issuer-uri=https://oidc.test/realms/master",
            "platform.oidc.authorized-party=s2u2m-platform")
        .run(
            ctx -> {
              PlatformProperties p = ctx.getBean(PlatformProperties.class);
              assertThat(p.issuerUri()).isEqualTo("https://oidc.test/realms/master");
              assertThat(p.authorizedParty()).isEqualTo("s2u2m-platform");
            });
  }

  @Test
  void failsStartupWhenIssuerMissing() {
    runner
        .withPropertyValues("platform.oidc.authorized-party=s2u2m-platform")
        .run(ctx -> assertThat(ctx).hasFailed());
  }

  @Test
  void failsStartupWhenAuthorizedPartyMissing() {
    runner
        .withPropertyValues("platform.oidc.issuer-uri=https://oidc.test/realms/master")
        .run(ctx -> assertThat(ctx).hasFailed());
  }

  @Test
  void failsStartupWhenValuesBlank() {
    runner
        .withPropertyValues("platform.oidc.issuer-uri= ", "platform.oidc.authorized-party=x")
        .run(ctx -> assertThat(ctx).hasFailed());
  }

  @Test
  void constructorRejectsBlankValues() {
    assertThatThrownBy(() -> new PlatformProperties(null, "a"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new PlatformProperties("https://x", " "))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
