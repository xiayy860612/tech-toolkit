package tech.toolkit.platform.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

class LazyJwtDecoderTest {

  private static final Jwt JWT =
      new Jwt(
          "t",
          Instant.now(),
          Instant.now().plusSeconds(60),
          Map.of("alg", "none"),
          Map.of("sub", "u"));

  @Test
  void buildsDelegateOnceOnFirstUse() {
    AtomicInteger builds = new AtomicInteger();
    LazyJwtDecoder decoder =
        new LazyJwtDecoder(
            () -> {
              builds.incrementAndGet();
              return (JwtDecoder) token -> JWT;
            });
    assertThat(builds).hasValue(0);
    assertThat(decoder.decode("a")).isSameAs(JWT);
    assertThat(decoder.decode("b")).isSameAs(JWT);
    assertThat(builds).hasValue(1);
  }

  @Test
  void failedDiscoveryIsNotCachedAndHidesCause() {
    AtomicInteger calls = new AtomicInteger();
    LazyJwtDecoder decoder =
        new LazyJwtDecoder(
            () -> {
              if (calls.incrementAndGet() == 1) {
                throw new IllegalArgumentException("https://internal.example/secret-path");
              }
              return token -> JWT;
            });
    assertThatThrownBy(() -> decoder.decode("a"))
        .isInstanceOf(JwtException.class)
        .hasMessageNotContaining("internal.example");
    assertThat(decoder.decode("a")).isSameAs(JWT);
  }
}
