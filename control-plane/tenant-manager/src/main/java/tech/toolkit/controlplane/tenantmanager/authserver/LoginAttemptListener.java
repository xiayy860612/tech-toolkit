package tech.toolkit.controlplane.tenantmanager.authserver;

import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.security.authentication.event.AbstractAuthenticationFailureEvent;
import org.springframework.security.authentication.event.AuthenticationFailureBadCredentialsEvent;
import org.springframework.security.authentication.event.AuthenticationSuccessEvent;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;

/** Feeds password outcomes into the per-account failure counter that drives lockout. */
@Component
class LoginAttemptListener {

  private final UserService users;
  private final AuthServerProperties properties;

  LoginAttemptListener(UserService users, AuthServerProperties properties) {
    this.users = users;
    this.properties = properties;
  }

  @EventListener
  void onBadCredentials(AuthenticationFailureBadCredentialsEvent event) {
    countFailure(event);
  }

  private void countFailure(AbstractAuthenticationFailureEvent event) {
    users.recordLoginFailure(
        event.getAuthentication().getName(),
        properties.login().maxFailures(),
        properties.login().lockDuration());
  }

  @EventListener
  void onSuccess(AuthenticationSuccessEvent event) {
    if (event.getAuthentication().getPrincipal() instanceof UserDetails details) {
      try {
        users.recordLoginSuccess(UUID.fromString(details.getUsername()));
      } catch (IllegalArgumentException notAUserId) {
        // not one of our end-user principals; nothing to reset
      }
    }
  }
}
