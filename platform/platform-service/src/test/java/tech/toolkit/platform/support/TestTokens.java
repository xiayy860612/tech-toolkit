package tech.toolkit.platform.support;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;

/** Issues RS256 test tokens with locally generated keys; never talks to a real Keycloak. */
public final class TestTokens {

  public static final String ISSUER = "https://oidc.test/realms/master";
  public static final String AUTHORIZED_PARTY = "s2u2m-platform";

  private static final RSAKey SIGNING_KEY = generate("signing");
  private static final RSAKey OTHER_KEY = generate("other");

  private TestTokens() {}

  /** Public half of the key that legitimate tokens are signed with (our local "JWKS"). */
  public static RSAKey trustedPublicKey() {
    return SIGNING_KEY.toPublicJWK();
  }

  /** A valid token for a user with a full name. */
  public static String valid() {
    return token(claims().build(), SIGNING_KEY);
  }

  public static JWTClaimsSet.Builder claims() {
    Instant now = Instant.now();
    return new JWTClaimsSet.Builder()
        .issuer(ISSUER)
        .subject("user-1")
        .claim("azp", AUTHORIZED_PARTY)
        .claim("preferred_username", "alice")
        .claim("name", "Alice Liddell")
        .claim("email", "alice@example.com")
        .issueTime(Date.from(now))
        .expirationTime(Date.from(now.plus(Duration.ofMinutes(5))));
  }

  /** Claims of a token that expired ten minutes ago (issued before it, as a real IdP would). */
  public static JWTClaimsSet expiredClaims() {
    Instant now = Instant.now();
    return claims()
        .issueTime(Date.from(now.minus(Duration.ofMinutes(20))))
        .expirationTime(Date.from(now.minus(Duration.ofMinutes(10))))
        .build();
  }

  /** Signs with the trusted key. */
  public static String token(JWTClaimsSet claims) {
    return token(claims, SIGNING_KEY);
  }

  /** Signs with an unrelated key, so the signature cannot verify against the trusted JWKS. */
  public static String tokenSignedByStranger(JWTClaimsSet claims) {
    return token(claims, OTHER_KEY);
  }

  private static String token(JWTClaimsSet claims, RSAKey key) {
    try {
      SignedJWT jwt =
          new SignedJWT(
              new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(), claims);
      jwt.sign(new RSASSASigner(key));
      return jwt.serialize();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private static RSAKey generate(String id) {
    try {
      return new RSAKeyGenerator(2048).keyID(id).generate();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
