package tech.toolkit.controlplane.tenantmanager.authserver;

import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tech.toolkit.controlplane.tenantmanager.identity.UserAccessRevoked;

/**
 * Deletes every OAuth2 authorization (and so every refresh token) of the user. Runs in the same
 * transaction as the change that caused it, so both commit or neither does. Access tokens already
 * issued live at most five more minutes; the API re-checks the user on each request.
 */
@Component
class AccessRevocationListener {

  private final JdbcTemplate jdbc;

  AccessRevocationListener(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @EventListener
  void on(UserAccessRevoked event) {
    String principal = event.userId().toString();
    jdbc.update("delete from oauth2_authorization where principal_name = ?", principal);
    jdbc.update("delete from oauth2_authorization_consent where principal_name = ?", principal);
  }
}
