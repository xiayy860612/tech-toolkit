package tech.toolkit.controlplane.tenantmanager.authserver;

import java.time.Clock;
import java.util.List;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;

/**
 * Looks a user up by the login they typed (username or email). The returned principal name is the
 * user id, so tokens carry a stable {@code sub} and grants are revoked by id.
 */
@Service
class TenantUserDetailsService implements UserDetailsService {

  private final UserService users;
  private final Clock clock;

  TenantUserDetailsService(UserService users, Clock clock) {
    this.users = users;
    this.clock = clock;
  }

  @Override
  public UserDetails loadUserByUsername(String login) {
    User user =
        users.findByLogin(login).orElseThrow(() -> new UsernameNotFoundException("unknown login"));
    boolean locked =
        user.getLockedUntil() != null && user.getLockedUntil().isAfter(clock.instant());
    return org.springframework.security.core.userdetails.User.withUsername(user.getId().toString())
        .password(user.getPasswordHash())
        .authorities(List.of())
        .disabled(user.getStatus() != UserStatus.ACTIVE)
        .accountLocked(locked)
        .build();
  }
}
