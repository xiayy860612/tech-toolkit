package tech.toolkit.platform.support;

import java.time.Instant;
import java.util.UUID;
import tech.toolkit.platform.session.Session;
import tech.toolkit.platform.session.SessionStore;

/** Puts a ready-made session (with the given access token) into a store; returns its id. */
public final class TestSessions {

  private TestSessions() {}

  public static String withAccessToken(SessionStore store, String accessToken) {
    Instant now = Instant.now();
    String id = "test-session-" + UUID.randomUUID();
    store.save(
        new Session(
            id, "user-1", accessToken, "rt-secret", "idt-secret", now.plusSeconds(300), now, now));
    return id;
  }
}
