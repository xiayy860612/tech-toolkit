package tech.toolkit.platform.session;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Session lifecycle: create, authenticate (idle/absolute timeout, automatic token refresh),
 * destroy. Only one refresh runs per session at a time.
 */
public class SessionService {

  /** Refresh when the access token has less than this left. */
  static final Duration REFRESH_SKEW = Duration.ofSeconds(30);

  private final SessionStore store;
  private final TokenRefresher refresher;
  private final SessionProperties props;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();
  private final ConcurrentHashMap<String, Object> refreshLocks = new ConcurrentHashMap<>();

  public SessionService(
      SessionStore store, TokenRefresher refresher, SessionProperties props, Clock clock) {
    this.store = store;
    this.refresher = refresher;
    this.props = props;
    this.clock = clock;
  }

  /** Creates a session with a fresh unguessable id (new on every login: no session fixation). */
  public String create(
      String sub, String accessToken, String refreshToken, String idToken, long expiresInSeconds) {
    Instant now = clock.instant();
    store.removeIf(s -> isDead(s, now));
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    String id = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    store.save(
        new Session(
            id,
            sub,
            accessToken,
            refreshToken,
            idToken,
            now.plusSeconds(expiresInSeconds),
            now,
            now));
    return id;
  }

  /** Returns the live session (refreshed if needed) or throws {@link SessionException}. */
  public Session authenticate(String id) {
    if (id == null || id.isBlank()) throw unauthenticated();
    Session session = store.find(id).orElseThrow(SessionService::unauthenticated);
    if (isDead(session, clock.instant())) {
      destroy(id);
      throw unauthenticated();
    }
    if (needsRefresh(session, clock.instant())) {
      session = refresh(id);
    }
    Session touched = session.touched(clock.instant());
    if (!store.update(touched)) throw unauthenticated(); // destroyed meanwhile (e.g. logout)
    return touched;
  }

  public Optional<Session> find(String id) {
    return store.find(id);
  }

  public void destroy(String id) {
    store.delete(id);
    if (id != null) refreshLocks.remove(id);
  }

  private Session refresh(String id) {
    synchronized (refreshLocks.computeIfAbsent(id, k -> new Object())) {
      Session current = store.find(id).orElseThrow(SessionService::unauthenticated);
      Instant now = clock.instant();
      if (!needsRefresh(current, now)) return current; // another request already refreshed it
      if (current.refreshToken() == null || current.refreshToken().isBlank()) {
        destroy(id);
        throw unauthenticated();
      }
      try {
        RefreshedTokens t = refresher.refresh(current.refreshToken());
        Session updated =
            current.withTokens(
                t.accessToken(),
                orElse(t.refreshToken(), current.refreshToken()),
                orElse(t.idToken(), current.idToken()),
                now.plusSeconds(t.expiresIn()));
        store.update(updated);
        return updated;
      } catch (SessionException e) {
        if (e.kind() == SessionException.Kind.UNAUTHENTICATED) {
          destroy(id);
          throw e;
        }
        // IdP unreachable: keep the session; an unexpired token can still be used meanwhile
        if (current.accessExpiresAt().isAfter(now)) return current;
        throw e;
      }
    }
  }

  private boolean isDead(Session s, Instant now) {
    return !s.lastAccessedAt().plus(props.idle()).isAfter(now)
        || !s.createdAt().plus(props.absolute()).isAfter(now);
  }

  private static boolean needsRefresh(Session s, Instant now) {
    return !s.accessExpiresAt().minus(REFRESH_SKEW).isAfter(now);
  }

  private static String orElse(String value, String fallback) {
    return value == null || value.isBlank() ? fallback : value;
  }

  private static SessionException unauthenticated() {
    return new SessionException(SessionException.Kind.UNAUTHENTICATED);
  }
}
