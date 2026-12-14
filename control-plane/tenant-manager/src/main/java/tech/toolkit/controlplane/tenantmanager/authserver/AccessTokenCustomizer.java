package tech.toolkit.controlplane.tenantmanager.authserver;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType;
import org.springframework.security.oauth2.server.authorization.token.JwtEncodingContext;
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenCustomizer;

/** Adds the audience and platform roles to access tokens. Roles are re-read on every refresh. */
class AccessTokenCustomizer implements OAuth2TokenCustomizer<JwtEncodingContext> {

  static final String AUDIENCE = "tenant-manager-api";
  static final String ROLES_CLAIM = "platform_roles";

  private final UserClaimsSource claims;

  AccessTokenCustomizer(UserClaimsSource claims) {
    this.claims = claims;
  }

  @Override
  public void customize(JwtEncodingContext context) {
    if (!OAuth2TokenType.ACCESS_TOKEN.equals(context.getTokenType())) {
      return;
    }
    UUID userId = UUID.fromString(context.getPrincipal().getName());
    // Mutable ArrayLists: the JDBC authorization service's Jackson allow-list rejects
    // java.util.ImmutableCollections types when it persists token claims.
    context
        .getClaims()
        .audience(new ArrayList<>(List.of(AUDIENCE)))
        .claim(ROLES_CLAIM, new ArrayList<>(claims.platformRoles(userId)));
  }
}
