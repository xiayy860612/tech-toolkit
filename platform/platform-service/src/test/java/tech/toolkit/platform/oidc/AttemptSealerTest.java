package tech.toolkit.platform.oidc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class AttemptSealerTest {

  private static final Instant NOW = Instant.parse("2026-12-01T00:00:00Z");
  private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
  private final AttemptSealer sealer = new AttemptSealer("secret-a", clock);

  private Attempt attempt(Instant expiresAt) {
    return new Attempt(
        "state-value", "no", "verifier", "http://localhost:3000/auth/callback", expiresAt);
  }

  @Test
  void roundTrips() {
    Attempt a = attempt(NOW.plus(Duration.ofMinutes(5)));
    assertThat(sealer.open(sealer.seal(a))).contains(a);
  }

  @Test
  void sealedValueHidesPlaintext() {
    String sealed = sealer.seal(attempt(NOW.plusSeconds(60)));
    assertThat(sealed).doesNotContain("verifier").doesNotContain("state-value");
  }

  @Test
  void rejectsExpired() {
    assertThat(sealer.open(sealer.seal(attempt(NOW.minusSeconds(1))))).isEmpty();
  }

  @Test
  void rejectsTamperedAndGarbage() {
    String sealed = sealer.seal(attempt(NOW.plusSeconds(60)));
    char flipped = sealed.charAt(sealed.length() - 2) == 'A' ? 'B' : 'A';
    String tampered =
        sealed.substring(0, sealed.length() - 2) + flipped + sealed.charAt(sealed.length() - 1);
    assertThat(sealer.open(tampered)).isEmpty();
    assertThat(sealer.open("not-base64!!")).isEmpty();
    assertThat(sealer.open("AAAA")).isEmpty();
    assertThat(sealer.open("")).isEmpty();
    assertThat(sealer.open(null)).isEmpty();
  }

  @Test
  void rejectsValueSealedWithOtherSecret() {
    String sealed = new AttemptSealer("secret-b", clock).seal(attempt(NOW.plusSeconds(60)));
    assertThat(sealer.open(sealed)).isEmpty();
  }

  @Test
  void rejectsFieldsContainingSeparator() {
    Attempt bad = new Attempt("a\nb", "n", "v", "http://x/", NOW.plusSeconds(60));
    assertThatThrownBy(() -> sealer.seal(bad)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void attemptToStringIsRedacted() {
    assertThat(attempt(NOW).toString()).doesNotContain("verifier").doesNotContain("state-value");
  }
}
