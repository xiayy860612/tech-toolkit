package tech.toolkit.controlplane.tenantmanager.authserver;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/**
 * Builds the signing key from PEM text (PKCS#8 private key, X.509 public key). The key id is the
 * RFC 7638 thumbprint, so it is stable across restarts. Error messages never contain key material.
 */
final class PemKeys {

  private static final int MIN_BITS = 2048;

  private PemKeys() {}

  static RSAKey rsaKey(String privatePem, String publicPem) {
    try {
      KeyFactory factory = KeyFactory.getInstance("RSA");
      RSAPrivateKey privateKey =
          (RSAPrivateKey)
              factory.generatePrivate(new PKCS8EncodedKeySpec(der(privatePem, "PRIVATE KEY")));
      RSAPublicKey publicKey =
          (RSAPublicKey)
              factory.generatePublic(new X509EncodedKeySpec(der(publicPem, "PUBLIC KEY")));
      if (!privateKey.getModulus().equals(publicKey.getModulus())) {
        throw new IllegalArgumentException("JWK 私钥与公钥不匹配");
      }
      if (publicKey.getModulus().bitLength() < MIN_BITS) {
        throw new IllegalArgumentException("JWK 密钥长度至少 2048 位");
      }
      RSAKey key =
          new RSAKey.Builder(publicKey)
              .privateKey(privateKey)
              .keyUse(KeyUse.SIGNATURE)
              .algorithm(JWSAlgorithm.RS256)
              .build();
      return new RSAKey.Builder(key).keyID(key.computeThumbprint().toString()).build();
    } catch (GeneralSecurityException | JOSEException | ClassCastException e) {
      throw new IllegalArgumentException("无法解析 JWK 的 PEM 内容");
    }
  }

  private static byte[] der(String pem, String label) {
    String text = pem == null ? "" : pem.replace("\\n", "\n").trim();
    String begin = "-----BEGIN " + label + "-----";
    String end = "-----END " + label + "-----";
    if (!text.startsWith(begin) || !text.endsWith(end)) {
      throw new IllegalArgumentException("JWK 的 PEM 需为 " + label + " 格式");
    }
    String body = text.substring(begin.length(), text.length() - end.length());
    try {
      return Base64.getMimeDecoder().decode(body);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("无法解析 JWK 的 PEM 内容");
    }
  }
}
