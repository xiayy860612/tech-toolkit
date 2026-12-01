package tech.toolkit.platform.oidc;

import java.util.Map;

/** Port to the identity provider; the HTTP adapter is {@link HttpIdpClient}. */
public interface IdpClient {

  IdpMetadata metadata();

  /** POSTs the form to the token endpoint. 4xx → REJECTED, 5xx/network → UNAVAILABLE. */
  IdpTokens token(Map<String, String> form);

  /** Verifies signature, issuer, audience and expiry; REJECTED when invalid. */
  IdTokenClaims verifyIdToken(String idToken);
}
