package tech.toolkit.platform.oidc;

import java.time.Instant;

/** One login attempt: what must survive the browser round-trip to the IdP. */
public record Attempt(
    String state, String nonce, String codeVerifier, String redirectUri, Instant expiresAt) {

  @Override
  public String toString() {
    return "Attempt[redacted]";
  }
}
