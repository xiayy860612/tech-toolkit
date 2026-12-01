package tech.toolkit.platform.session;

import java.time.Instant;

/** A logged-in user's server-side session. Holds the Keycloak tokens; never leaves the service. */
public record Session(
    String id,
    String sub,
    String accessToken,
    String refreshToken,
    String idToken,
    Instant accessExpiresAt,
    Instant createdAt,
    Instant lastAccessedAt) {

  public Session withTokens(
      String newAccessToken, String newRefreshToken, String newIdToken, Instant newExpiresAt) {
    return new Session(
        id,
        sub,
        newAccessToken,
        newRefreshToken,
        newIdToken,
        newExpiresAt,
        createdAt,
        lastAccessedAt);
  }

  public Session touched(Instant at) {
    return new Session(id, sub, accessToken, refreshToken, idToken, accessExpiresAt, createdAt, at);
  }

  /** Redacted: the id is a bearer credential and the tokens are secrets. */
  @Override
  public String toString() {
    return "Session[redacted]";
  }
}
