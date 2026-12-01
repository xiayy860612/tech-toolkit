package tech.toolkit.platform.session;

/** Result of a refresh-token grant; {@code refreshToken}/{@code idToken} may be null. */
public record RefreshedTokens(
    String accessToken, String refreshToken, String idToken, long expiresIn) {

  @Override
  public String toString() {
    return "RefreshedTokens[redacted]";
  }
}
