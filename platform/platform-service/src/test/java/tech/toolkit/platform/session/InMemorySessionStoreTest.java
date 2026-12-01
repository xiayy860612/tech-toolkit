package tech.toolkit.platform.session;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class InMemorySessionStoreTest {

  private final InMemorySessionStore store = new InMemorySessionStore();
  private final Instant now = Instant.parse("2026-12-01T00:00:00Z");

  private Session session(String id) {
    return new Session(id, "sub", "at", "rt", "idt", now.plusSeconds(60), now, now);
  }

  @Test
  void savesFindsReplacesAndDeletes() {
    assertThat(store.find("a")).isEmpty();
    store.save(session("a"));
    assertThat(store.find("a")).contains(session("a"));
    Session touched = session("a").touched(now.plusSeconds(5));
    store.save(touched);
    assertThat(store.find("a")).contains(touched);
    store.delete("a");
    assertThat(store.find("a")).isEmpty();
    store.delete("never-existed"); // no-op
  }

  @Test
  void removeIfDropsMatchingSessionsOnly() {
    store.save(session("keep"));
    store.save(session("drop"));
    store.removeIf(s -> s.id().equals("drop"));
    assertThat(store.find("keep")).isPresent();
    assertThat(store.find("drop")).isEmpty();
  }

  @Test
  void nullIdIsNotFound() {
    assertThat(store.find(null)).isEmpty();
  }

  @Test
  void sessionToStringIsRedacted() {
    assertThat(session("id-x").toString()).doesNotContain("id-x").doesNotContain("rt");
  }

  @Test
  void withTokensReplacesTokensAndKeepsIdentity() {
    Session s = session("a").withTokens("at2", "rt2", "idt2", now.plusSeconds(120));
    assertThat(s.id()).isEqualTo("a");
    assertThat(s.sub()).isEqualTo("sub");
    assertThat(s.accessToken()).isEqualTo("at2");
    assertThat(s.accessExpiresAt()).isEqualTo(now.plusSeconds(120));
  }
}
