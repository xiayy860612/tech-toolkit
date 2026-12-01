package tech.toolkit.platform.oidc;

import java.time.Clock;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tech.toolkit.platform.config.PlatformProperties;
import tech.toolkit.platform.session.InMemorySessionStore;
import tech.toolkit.platform.session.RefreshedTokens;
import tech.toolkit.platform.session.SessionException;
import tech.toolkit.platform.session.SessionProperties;
import tech.toolkit.platform.session.SessionService;
import tech.toolkit.platform.session.SessionStore;
import tech.toolkit.platform.session.TokenRefresher;

@Configuration
@EnableConfigurationProperties(SessionProperties.class)
class OidcConfig {

  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }

  @Bean
  AttemptSealer attemptSealer(PlatformProperties props, Clock clock) {
    return new AttemptSealer(props.clientSecret(), clock);
  }

  @Bean
  IdpClient idpClient(PlatformProperties props) {
    return new HttpIdpClient(props);
  }

  @Bean
  OidcClientService oidcClientService(
      IdpClient idp, AttemptSealer sealer, PlatformProperties props, Clock clock) {
    return new OidcClientService(idp, sealer, props, clock);
  }

  @Bean
  SessionStore sessionStore() {
    return new InMemorySessionStore();
  }

  /** Adapts the OIDC refresh-token grant to the session package's port. */
  @Bean
  TokenRefresher tokenRefresher(OidcClientService oidc) {
    return refreshToken -> {
      try {
        TokenSet t = oidc.refresh(refreshToken);
        return new RefreshedTokens(t.accessToken(), t.refreshToken(), t.idToken(), t.expiresIn());
      } catch (OidcException e) {
        throw new SessionException(
            e.kind() == OidcException.Kind.UNAVAILABLE
                ? SessionException.Kind.UNAVAILABLE
                : SessionException.Kind.UNAUTHENTICATED);
      }
    };
  }

  @Bean
  SessionService sessionService(
      SessionStore store, TokenRefresher refresher, SessionProperties props, Clock clock) {
    return new SessionService(store, refresher, props, clock);
  }
}
