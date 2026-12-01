package tech.toolkit.platform.session;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tech.toolkit.platform.support.MutableClock;

class SessionServiceTest {

  private final MutableClock clock = new MutableClock(Instant.parse("2026-12-01T00:00:00Z"));
  private final InMemorySessionStore store = new InMemorySessionStore();
  private final SessionProperties props =
      new SessionProperties(Duration.ofMinutes(30), Duration.ofHours(8));
  private final AtomicInteger refreshCalls = new AtomicInteger();
  private volatile SessionException refreshFailure;
  private volatile long refreshDelayMs;
  private SessionService sessions;

  @BeforeEach
  void setUp() {
    TokenRefresher refresher =
        refreshToken -> {
          refreshCalls.incrementAndGet();
          if (refreshDelayMs > 0) {
            try {
              Thread.sleep(refreshDelayMs);
            } catch (InterruptedException e) {
              Thread.currentThread().interrupt();
            }
          }
          if (refreshFailure != null) throw refreshFailure;
          return new RefreshedTokens("at-new", "rt-new", "idt-new", 300);
        };
    sessions = new SessionService(store, refresher, props, clock);
  }

  private String create(long expiresIn) {
    return sessions.create("user-1", "at", "rt", "idt", expiresIn);
  }

  @Test
  void createIssuesLongRandomDistinctIds() {
    String a = create(300);
    String b = create(300);
    assertThat(a).hasSizeGreaterThanOrEqualTo(43).isNotEqualTo(b);
    assertThat(store.find(a)).isPresent();
    assertThat(store.find(a).orElseThrow().sub()).isEqualTo("user-1");
  }

  @Test
  void createPurgesSessionsThatAreAlreadyDead() {
    String old = create(300);
    clock.advance(Duration.ofHours(9));
    create(300);
    assertThat(store.find(old)).isEmpty();
  }

  @Test
  void authenticateReturnsSessionAndTouchesIt() {
    String id = create(100_000);
    clock.advance(Duration.ofMinutes(10));
    Session s = sessions.authenticate(id);
    assertThat(s.accessToken()).isEqualTo("at");
    assertThat(store.find(id).orElseThrow().lastAccessedAt()).isEqualTo(clock.instant());
    assertThat(refreshCalls).hasValue(0);
  }

  @Test
  void unknownOrBlankIdIsUnauthenticated() {
    assertUnauthenticated("nope");
    assertUnauthenticated("");
    assertUnauthenticated(null);
  }

  @Test
  void idleTimeoutDestroysSession() {
    String id = create(100_000);
    clock.advance(Duration.ofMinutes(31));
    assertUnauthenticated(id);
    assertThat(store.find(id)).isEmpty();
  }

  @Test
  void activityKeepsSessionAliveUntilAbsoluteTimeout() {
    String id = create(1_000_000);
    for (int i = 0; i < 15; i++) {
      clock.advance(Duration.ofMinutes(29));
      assertThat(sessions.authenticate(id)).isNotNull(); // 7h15m in, still active
    }
    clock.advance(Duration.ofMinutes(29)); // 7h44m
    assertThat(sessions.authenticate(id)).isNotNull();
    clock.advance(Duration.ofMinutes(29)); // past 8h since login
    assertUnauthenticated(id);
    assertThat(store.find(id)).isEmpty();
  }

  @Test
  void refreshesWhenAccessTokenIsWithin30SecondsOfExpiry() {
    String id = create(40);
    clock.advance(Duration.ofSeconds(15)); // 25s left
    Session s = sessions.authenticate(id);
    assertThat(refreshCalls).hasValue(1);
    assertThat(s.accessToken()).isEqualTo("at-new");
    assertThat(store.find(id).orElseThrow().refreshToken()).isEqualTo("rt-new");
    assertThat(s.accessExpiresAt()).isEqualTo(clock.instant().plusSeconds(300));
  }

  @Test
  void refreshKeepsOldTokensWhenIdpOmitsThem() {
    TokenRefresher partial = t -> new RefreshedTokens("at-2", null, null, 300);
    SessionService svc = new SessionService(store, partial, props, clock);
    String id = svc.create("u", "at", "rt-old", "idt-old", 10);
    Session s = svc.authenticate(id);
    assertThat(s.refreshToken()).isEqualTo("rt-old");
    assertThat(s.idToken()).isEqualTo("idt-old");
    assertThat(s.accessToken()).isEqualTo("at-2");
  }

  @Test
  void rejectedRefreshDestroysSession() {
    String id = create(10);
    refreshFailure = new SessionException(SessionException.Kind.UNAUTHENTICATED);
    assertUnauthenticated(id);
    assertThat(store.find(id)).isEmpty();
  }

  @Test
  void missingRefreshTokenDestroysSessionWhenAccessTokenExpires() {
    String id = sessions.create("u", "at", null, "idt", 10);
    assertUnauthenticated(id);
    assertThat(store.find(id)).isEmpty();
  }

  @Test
  void idpDownKeepsSessionAndStillServesUnexpiredToken() {
    String id = create(20); // inside the 30s window but not yet expired
    refreshFailure = new SessionException(SessionException.Kind.UNAVAILABLE);
    assertThat(sessions.authenticate(id).accessToken()).isEqualTo("at");
    assertThat(store.find(id)).isPresent();
  }

  @Test
  void idpDownWithExpiredTokenIsUnavailableButSessionIsKept() {
    String id = create(20);
    clock.advance(Duration.ofSeconds(25));
    refreshFailure = new SessionException(SessionException.Kind.UNAVAILABLE);
    assertThatThrownBy(() -> sessions.authenticate(id))
        .isInstanceOf(SessionException.class)
        .extracting("kind")
        .isEqualTo(SessionException.Kind.UNAVAILABLE);
    assertThat(store.find(id)).isPresent();
  }

  @Test
  void concurrentRequestsShareOneRefresh() throws Exception {
    String id = create(10);
    refreshDelayMs = 150;
    int n = 8;
    ExecutorService pool = Executors.newFixedThreadPool(n);
    CountDownLatch go = new CountDownLatch(1);
    List<Future<Session>> results = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      results.add(
          pool.submit(
              () -> {
                go.await();
                return sessions.authenticate(id);
              }));
    }
    go.countDown();
    for (Future<Session> f : results) {
      assertThat(f.get().accessToken()).isEqualTo("at-new");
    }
    pool.shutdown();
    assertThat(refreshCalls).hasValue(1);
  }

  @Test
  void findAndDestroy() {
    String id = create(300);
    assertThat(sessions.find(id)).isPresent();
    assertThat(sessions.find("nope")).isEmpty();
    assertThat(sessions.find(null)).isEmpty();
    sessions.destroy(id);
    assertThat(sessions.find(id)).isEmpty();
    sessions.destroy("nope"); // no-op
  }

  private void assertUnauthenticated(String id) {
    assertThatThrownBy(() -> sessions.authenticate(id))
        .isInstanceOf(SessionException.class)
        .extracting("kind")
        .isEqualTo(SessionException.Kind.UNAUTHENTICATED);
  }
}
