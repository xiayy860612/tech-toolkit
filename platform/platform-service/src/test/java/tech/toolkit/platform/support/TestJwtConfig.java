package tech.toolkit.platform.support;

import com.nimbusds.jose.jwk.RSAKey;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import tech.toolkit.platform.config.PlatformJwtValidators;
import tech.toolkit.platform.config.PlatformProperties;

/**
 * Replaces the remote-JWKS decoder with one backed by the local test key, keeping the production
 * validators (iss, exp/nbf, azp) so the real rules are what is under test.
 */
@TestConfiguration
public class TestJwtConfig {

  @Bean
  @Primary
  JwtDecoder localJwtDecoder(PlatformProperties properties) throws Exception {
    RSAKey publicKey = TestTokens.trustedPublicKey();
    NimbusJwtDecoder decoder = NimbusJwtDecoder.withPublicKey(publicKey.toRSAPublicKey()).build();
    decoder.setJwtValidator(PlatformJwtValidators.create(properties));
    return decoder;
  }
}
