package tech.toolkit.platform.oidc;

public record LoginStart(String authorizationUrl, String attempt) {

  @Override
  public String toString() {
    return "LoginStart[redacted]";
  }
}
