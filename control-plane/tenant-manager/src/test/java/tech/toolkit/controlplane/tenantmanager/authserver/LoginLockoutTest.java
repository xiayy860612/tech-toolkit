package tech.toolkit.controlplane.tenantmanager.authserver;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.support.MutableClock;
import tech.toolkit.controlplane.tenantmanager.support.OidcFlow;

class LoginLockoutTest extends IntegrationTestBase {

  @Autowired MockMvc mvc;
  @Autowired MutableClock clock;

  private String attempt(String login, String password) throws Exception {
    return new OidcFlow(mvc).submitLogin(login, password).getResponse().getRedirectedUrl();
  }

  @Test
  void accountLocksAfterConsecutiveFailuresAndUnlocksAfterTheWindow() throws Exception {
    User user = newUser("lock");
    for (int i = 0; i < 3; i++) {
      assertThat(attempt(user.getUsername(), "wrong-password-value")).isEqualTo("/login?error");
    }

    // Even the right password is refused while locked, with the same generic response.
    assertThat(attempt(user.getUsername(), PASSWORD)).isEqualTo("/login?error");

    clock.advance(Duration.ofMinutes(16));
    assertThat(attempt(user.getUsername(), PASSWORD)).isNotEqualTo("/login?error");
    assertThat(userService.get(user.getId()).getFailedAttempts()).isZero();
    assertThat(userService.get(user.getId()).getLockedUntil()).isNull();
  }

  @Test
  void successfulLoginResetsTheFailureCounter() throws Exception {
    User user = newUser("reset");
    attempt(user.getUsername(), "wrong-password-value");
    attempt(user.getUsername(), "wrong-password-value");
    assertThat(userService.get(user.getId()).getFailedAttempts()).isEqualTo(2);

    assertThat(attempt(user.getUsername(), PASSWORD)).isNotEqualTo("/login?error");
    assertThat(userService.get(user.getId()).getFailedAttempts()).isZero();

    // Two more failures after the reset do not lock (threshold is 3).
    attempt(user.getUsername(), "wrong-password-value");
    attempt(user.getUsername(), "wrong-password-value");
    assertThat(attempt(user.getUsername(), PASSWORD)).isNotEqualTo("/login?error");
  }

  @Test
  void failuresForUnknownAccountsAreIgnored() throws Exception {
    assertThat(attempt("ghost-account-xyz", "wrong-password-value")).isEqualTo("/login?error");
  }
}
