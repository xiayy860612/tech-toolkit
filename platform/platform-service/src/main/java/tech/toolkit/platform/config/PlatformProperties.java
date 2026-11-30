package tech.toolkit.platform.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Token acceptance rules. Bound from {@code PLATFORM_OIDC_ISSUER_URI} and {@code
 * PLATFORM_OIDC_AUTHORIZED_PARTY}; a missing or blank value fails startup.
 *
 * @param issuerUri the only accepted {@code iss}; also where the JWKS is discovered
 * @param authorizedParty the only accepted {@code azp} (the OIDC client that obtained the token)
 */
@ConfigurationProperties("platform.oidc")
public record PlatformProperties(String issuerUri, String authorizedParty) {

  public PlatformProperties {
    issuerUri = require(issuerUri, "platform.oidc.issuer-uri (PLATFORM_OIDC_ISSUER_URI)");
    authorizedParty =
        require(authorizedParty, "platform.oidc.authorized-party (PLATFORM_OIDC_AUTHORIZED_PARTY)");
  }

  private static String require(String value, String name) {
    if (value == null || value.isBlank()) {
      throw new IllegalArgumentException(name + " must be set");
    }
    return value.strip();
  }
}
