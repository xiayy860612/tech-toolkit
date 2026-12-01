package tech.toolkit.platform.oidc;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tech.toolkit.platform.config.PlatformProperties;

@Configuration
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
}
