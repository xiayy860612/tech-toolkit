package tech.toolkit.platform.oidc;

import java.util.Map;

/** In-memory IdP double: records the form posted to the token endpoint. */
public class FakeIdpClient implements IdpClient {

  public IdpMetadata metadata =
      new IdpMetadata(
          "https://idp.test/auth",
          "https://idp.test/token",
          "https://idp.test/logout",
          "https://idp.test/jwks");
  public IdpTokens tokens = new IdpTokens("at", "rt", "idt", 60);
  public IdTokenClaims claims = null; // null => echo the nonce the service expects (set per test)
  public OidcException tokenFailure;
  public OidcException metadataFailure;
  public Map<String, String> lastForm;

  @Override
  public IdpMetadata metadata() {
    if (metadataFailure != null) throw metadataFailure;
    return metadata;
  }

  @Override
  public IdpTokens token(Map<String, String> form) {
    lastForm = form;
    if (tokenFailure != null) throw tokenFailure;
    return tokens;
  }

  @Override
  public IdTokenClaims verifyIdToken(String idToken) {
    if (claims == null) throw new OidcException(OidcException.Kind.REJECTED);
    return claims;
  }
}
