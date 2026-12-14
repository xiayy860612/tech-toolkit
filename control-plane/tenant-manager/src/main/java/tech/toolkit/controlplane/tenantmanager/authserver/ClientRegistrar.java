package tech.toolkit.controlplane.tenantmanager.authserver;

import java.time.Duration;
import java.util.UUID;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.oidc.OidcScopes;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.security.oauth2.server.authorization.settings.ClientSettings;
import org.springframework.security.oauth2.server.authorization.settings.TokenSettings;
import org.springframework.stereotype.Component;

/**
 * Registers (or updates) the platform-admin client from configuration at startup, idempotently, so
 * changing redirect URIs or the secret is a config change plus restart.
 */
@Component
class ClientRegistrar implements ApplicationRunner {

  static final Duration ACCESS_TOKEN_TTL = Duration.ofMinutes(5);
  static final Duration REFRESH_TOKEN_TTL = Duration.ofHours(8);

  private final RegisteredClientRepository clients;
  private final PasswordEncoder encoder;
  private final AuthServerProperties properties;

  ClientRegistrar(
      RegisteredClientRepository clients,
      PasswordEncoder encoder,
      AuthServerProperties properties) {
    this.clients = clients;
    this.encoder = encoder;
    this.properties = properties;
  }

  @Override
  public void run(ApplicationArguments args) {
    register();
  }

  void register() {
    AuthServerProperties.Client config = properties.client();
    RegisteredClient existing = clients.findByClientId(config.id());
    String rowId = existing != null ? existing.getId() : UUID.randomUUID().toString();

    RegisteredClient client =
        RegisteredClient.withId(rowId)
            .clientId(config.id())
            .clientName(config.id())
            .clientSecret(encoder.encode(config.secret()))
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
            .redirectUris(uris -> uris.addAll(config.redirectUris()))
            .postLogoutRedirectUris(uris -> uris.addAll(config.postLogoutRedirectUris()))
            .scope(OidcScopes.OPENID)
            .clientSettings(
                ClientSettings.builder()
                    .requireProofKey(true)
                    .requireAuthorizationConsent(false)
                    .build())
            .tokenSettings(
                TokenSettings.builder()
                    .accessTokenTimeToLive(ACCESS_TOKEN_TTL)
                    .refreshTokenTimeToLive(REFRESH_TOKEN_TTL)
                    .reuseRefreshTokens(false)
                    .build())
            .build();
    clients.save(client);
  }
}
