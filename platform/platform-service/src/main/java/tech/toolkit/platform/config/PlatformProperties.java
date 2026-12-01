package tech.toolkit.platform.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * OIDC settings. A missing or blank value fails startup. The client secret lives only here (and in
 * the deployment environment); platform-web never sees it.
 *
 * @param issuerUri the only accepted {@code iss}; also where discovery and the JWKS are found
 * @param authorizedParty the only accepted {@code azp}; also the OIDC client id this service uses
 * @param clientSecret OIDC client secret ({@code PLATFORM_OIDC_CLIENT_SECRET}); never logged
 * @param allowedRedirectUris exact-match allow-list for the login callback URI
 * @param allowedPostLogoutRedirectUris exact-match allow-list for the post-logout URI
 */
@ConfigurationProperties("platform.oidc")
public record PlatformProperties(
    String issuerUri,
    String authorizedParty,
    String clientSecret,
    List<String> allowedRedirectUris,
    List<String> allowedPostLogoutRedirectUris) {

  public PlatformProperties {
    issuerUri = require(issuerUri, "platform.oidc.issuer-uri (PLATFORM_OIDC_ISSUER_URI)");
    authorizedParty =
        require(authorizedParty, "platform.oidc.authorized-party (PLATFORM_OIDC_AUTHORIZED_PARTY)");
    clientSecret =
        require(clientSecret, "platform.oidc.client-secret (PLATFORM_OIDC_CLIENT_SECRET)");
    allowedRedirectUris =
        requireList(
            allowedRedirectUris,
            "platform.oidc.allowed-redirect-uris (PLATFORM_OIDC_ALLOWED_REDIRECT_URIS)");
    allowedPostLogoutRedirectUris =
        requireList(
            allowedPostLogoutRedirectUris,
            "platform.oidc.allowed-post-logout-redirect-uris"
                + " (PLATFORM_OIDC_ALLOWED_POST_LOGOUT_REDIRECT_URIS)");
  }

  /** Redacted: never print the client secret. */
  @Override
  public String toString() {
    return "PlatformProperties[redacted]";
  }

  private static String require(String value, String name) {
    if (value == null || value.isBlank()) {
      throw new IllegalArgumentException(name + " must be set");
    }
    return value.strip();
  }

  private static List<String> requireList(List<String> values, String name) {
    List<String> cleaned =
        values == null
            ? List.of()
            : values.stream().filter(v -> v != null && !v.isBlank()).map(String::strip).toList();
    if (cleaned.isEmpty()) {
      throw new IllegalArgumentException(name + " must be set");
    }
    return cleaned;
  }
}
