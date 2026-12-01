package tech.toolkit.platform.session;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class SessionHeaderTest {

  @Test
  void parsesSessionScheme() {
    assertThat(SessionHeader.parse("Session abc123")).contains("abc123");
    assertThat(SessionHeader.parse("session abc123")).contains("abc123");
  }

  @Test
  void rejectsMissingOtherSchemesAndBlank() {
    assertThat(SessionHeader.parse(null)).isEmpty();
    assertThat(SessionHeader.parse("")).isEmpty();
    assertThat(SessionHeader.parse("Bearer abc")).isEmpty();
    assertThat(SessionHeader.parse("Basic abc")).isEmpty();
    assertThat(SessionHeader.parse("Session")).isEmpty();
    assertThat(SessionHeader.parse("Session   ")).isEmpty();
    assertThat(SessionHeader.parse("Session a b")).isEmpty();
  }
}
