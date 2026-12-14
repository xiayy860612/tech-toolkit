package tech.toolkit.controlplane.tenantmanager.support;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPublicKey;
import java.util.Base64;

/** Throwaway RSA keys generated per test JVM; nothing secret is committed. */
public final class TestKeys {

  private static final KeyPair PAIR = generate(2048);

  private TestKeys() {}

  public static KeyPair generate(int bits) {
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
      generator.initialize(bits);
      return generator.generateKeyPair();
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  public static String privatePem() {
    return privatePem(PAIR);
  }

  public static String publicPem() {
    return publicPem(PAIR);
  }

  public static String privatePem(KeyPair pair) {
    return pem("PRIVATE KEY", pair.getPrivate().getEncoded());
  }

  public static String publicPem(KeyPair pair) {
    return pem("PUBLIC KEY", pair.getPublic().getEncoded());
  }

  public static java.security.PrivateKey privateKey() {
    return PAIR.getPrivate();
  }

  public static RSAPublicKey publicKey() {
    return (RSAPublicKey) PAIR.getPublic();
  }

  private static String pem(String label, byte[] der) {
    String body = Base64.getMimeEncoder(64, "\n".getBytes()).encodeToString(der);
    return "-----BEGIN " + label + "-----\n" + body + "\n-----END " + label + "-----\n";
  }
}
