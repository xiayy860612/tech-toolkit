package tech.toolkit.platform.oidc;

/** Response of {@code /token} and {@code /refresh}; {@code sub} is null for refresh. */
public record TokenSet(
    String sub, String accessToken, String refreshToken, String idToken, long expiresIn) {

  @Override
  public String toString() {
    return "TokenSet[redacted]";
  }
}
