package tech.toolkit.platform.oidc;

public record IdpTokens(String accessToken, String refreshToken, String idToken, long expiresIn) {

  @Override
  public String toString() {
    return "IdpTokens[redacted]";
  }
}
