package tech.toolkit.controlplane.tenantmanager.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.support.MutableClock;

@Transactional
class LoginAttemptsTest extends IntegrationTestBase {

  private static final Duration LOCK = Duration.ofMinutes(15);

  @Autowired MutableClock clock;

  @Test
  void locksOnTheConfiguredFailureAndRecordsWhenItEnds() {
    User user = newUser("lockme");

    userService.recordLoginFailure(user.getUsername(), 3, LOCK);
    userService.recordLoginFailure(user.getUsername(), 3, LOCK);
    assertThat(userService.get(user.getId()).getLockedUntil()).isNull();

    userService.recordLoginFailure(user.getUsername(), 3, LOCK);
    User locked = userService.get(user.getId());
    assertThat(locked.getFailedAttempts()).isEqualTo(3);
    assertThat(locked.getLockedUntil()).isEqualTo(clock.instant().plus(LOCK));
  }

  @Test
  void failuresMatchByEmailToo() {
    User user = newUser("byemail");

    userService.recordLoginFailure(user.getEmail().toUpperCase(), 3, LOCK);

    assertThat(userService.get(user.getId()).getFailedAttempts()).isEqualTo(1);
  }

  @Test
  void aFailureAfterTheLockExpiredStartsANewCount() {
    User user = newUser("expire");
    for (int i = 0; i < 3; i++) {
      userService.recordLoginFailure(user.getUsername(), 3, LOCK);
    }

    clock.advance(LOCK.plusSeconds(1));
    userService.recordLoginFailure(user.getUsername(), 3, LOCK);

    User after = userService.get(user.getId());
    assertThat(after.getFailedAttempts()).isEqualTo(1);
    assertThat(after.getLockedUntil()).isNull();
  }

  @Test
  void successClearsCounterAndLock() {
    User user = newUser("clear");
    for (int i = 0; i < 3; i++) {
      userService.recordLoginFailure(user.getUsername(), 3, LOCK);
    }

    userService.recordLoginSuccess(user.getId());

    User after = userService.get(user.getId());
    assertThat(after.getFailedAttempts()).isZero();
    assertThat(after.getLockedUntil()).isNull();
  }

  @Test
  void unknownOrBlankLoginsAreIgnored() {
    assertThatCode(
            () -> {
              userService.recordLoginFailure("nobody-at-all", 3, LOCK);
              userService.recordLoginFailure(null, 3, LOCK);
              userService.recordLoginSuccess(java.util.UUID.randomUUID());
            })
        .doesNotThrowAnyException();
  }
}
