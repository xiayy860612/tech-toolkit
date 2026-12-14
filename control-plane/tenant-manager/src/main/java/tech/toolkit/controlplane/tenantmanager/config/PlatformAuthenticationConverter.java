package tech.toolkit.controlplane.tenantmanager.config;

import java.util.Collection;
import java.util.UUID;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.stereotype.Component;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.role.Permission;
import tech.toolkit.controlplane.tenantmanager.role.PlatformRole;
import tech.toolkit.controlplane.tenantmanager.role.RoleService;

/**
 * Turns a verified token into an authentication whose authorities come from the database: the user
 * must exist and be ACTIVE, and permissions are those of the roles held right now. Nothing is taken
 * from token claims, so disabling a user or removing a role takes effect immediately.
 */
@Component
class PlatformAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {

  private final UserService users;
  private final RoleService roles;

  PlatformAuthenticationConverter(UserService users, RoleService roles) {
    this.users = users;
    this.roles = roles;
  }

  @Override
  public AbstractAuthenticationToken convert(Jwt jwt) {
    User user = activeUser(jwt.getSubject());
    var userRoles = roles.rolesOf(user.getId());
    return new PlatformAuthentication(
        new PlatformPrincipal(
            user.getId(),
            user.getUsername(),
            user.getDisplayName(),
            userRoles,
            PlatformRole.permissionsOf(userRoles)));
  }

  private User activeUser(String subject) {
    User user;
    try {
      user = users.get(UUID.fromString(subject));
    } catch (IllegalArgumentException | NullPointerException | NotFoundException e) {
      throw new InvalidBearerTokenException("The token's subject is not a known user");
    }
    if (user.getStatus() != UserStatus.ACTIVE) {
      throw new InvalidBearerTokenException("The token's user is not active");
    }
    return user;
  }

  static final class PlatformAuthentication extends AbstractAuthenticationToken {

    private final transient PlatformPrincipal principal;

    PlatformAuthentication(PlatformPrincipal principal) {
      super(authorities(principal));
      this.principal = principal;
      setAuthenticated(true);
    }

    private static Collection<GrantedAuthority> authorities(PlatformPrincipal principal) {
      return principal.permissions().stream()
          .map(Permission::name)
          .<GrantedAuthority>map(SimpleGrantedAuthority::new)
          .toList();
    }

    @Override
    public Object getCredentials() {
      return "";
    }

    @Override
    public Object getPrincipal() {
      return principal;
    }

    @Override
    public String getName() {
      return principal.id().toString();
    }
  }
}
