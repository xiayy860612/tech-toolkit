package tech.toolkit.platform.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class PlatformPropertiesTest {

  private static final String[] ALL = {
    "platform.oidc.issuer-uri=https://oidc.test/realms/master",
    "platform.oidc.authorized-party=s2u2m-platform",
    "platform.oidc.client-secret=s3cret",
    "platform.oidc.allowed-redirect-uris=http://localhost:3000/auth/callback,https://p.test/auth/callback",
    "platform.oidc.allowed-post-logout-redirect-uris=http://localhost:3000/"
  };

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner().withUserConfiguration(Config.class);

  @EnableConfigurationProperties(PlatformProperties.class)
  static class Config {}

  private static String[] without(String prefix) {
    return java.util.Arrays.stream(ALL).filter(s -> !s.startsWith(prefix)).toArray(String[]::new);
  }

  @Test
  void bindsAllValues() {
    runner
        .withPropertyValues(ALL)
        .run(
            ctx -> {
              PlatformProperties p = ctx.getBean(PlatformProperties.class);
              assertThat(p.issuerUri()).isEqualTo("https://oidc.test/realms/master");
              assertThat(p.authorizedParty()).isEqualTo("s2u2m-platform");
              assertThat(p.clientSecret()).isEqualTo("s3cret");
              assertThat(p.allowedRedirectUris())
                  .containsExactly(
                      "http://localhost:3000/auth/callback", "https://p.test/auth/callback");
              assertThat(p.allowedPostLogoutRedirectUris())
                  .containsExactly("http://localhost:3000/");
            });
  }

  @Test
  void failsStartupWhenAnyRequiredValueMissing() {
    for (String key :
        List.of(
            "platform.oidc.issuer-uri",
            "platform.oidc.authorized-party",
            "platform.oidc.client-secret",
            "platform.oidc.allowed-redirect-uris",
            "platform.oidc.allowed-post-logout-redirect-uris")) {
      runner.withPropertyValues(without(key)).run(ctx -> assertThat(ctx).hasFailed());
    }
  }

  @Test
  void failsStartupWhenValuesBlank() {
    runner
        .withPropertyValues(without("platform.oidc.issuer-uri"))
        .withPropertyValues("platform.oidc.issuer-uri= ")
        .run(ctx -> assertThat(ctx).hasFailed());
  }

  @Test
  void constructorRejectsBlankValues() {
    List<String> uris = List.of("http://x/");
    assertThatThrownBy(() -> new PlatformProperties(null, "a", "s", uris, uris))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new PlatformProperties("https://x", " ", "s", uris, uris))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new PlatformProperties("https://x", "a", "", uris, uris))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new PlatformProperties("https://x", "a", "s", List.of(), uris))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new PlatformProperties("https://x", "a", "s", uris, null))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void toStringDoesNotLeakSecret() {
    List<String> uris = List.of("http://x/");
    assertThat(new PlatformProperties("https://x", "a", "top-secret", uris, uris).toString())
        .doesNotContain("top-secret");
  }
}
