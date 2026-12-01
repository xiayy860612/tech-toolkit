package tech.toolkit.platform.oidc;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Seals an {@link Attempt} into an opaque, tamper-proof, expiring string (AES-256-GCM). The key is
 * derived from the client secret, so no extra secret is needed and the service stays stateless.
 */
public class AttemptSealer {

  private static final int IV_BYTES = 12;
  private static final int TAG_BITS = 128;
  private static final String SEP = "\n";

  private final SecretKeySpec key;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();

  public AttemptSealer(String clientSecret, Clock clock) {
    this.key = new SecretKeySpec(sha256("platform-login-attempt:" + clientSecret), "AES");
    this.clock = clock;
  }

  public String seal(Attempt a) {
    String plain =
        String.join(
            SEP, a.state(), a.nonce(), a.codeVerifier(), a.redirectUri(), a.expiresAt().toString());
    if (plain.split(SEP, -1).length != 5) {
      throw new IllegalArgumentException("attempt field contains separator");
    }
    try {
      byte[] iv = new byte[IV_BYTES];
      random.nextBytes(iv);
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
      byte[] ct = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
      byte[] out = new byte[iv.length + ct.length];
      System.arraycopy(iv, 0, out, 0, iv.length);
      System.arraycopy(ct, 0, out, iv.length, ct.length);
      return Base64.getUrlEncoder().withoutPadding().encodeToString(out);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("cannot seal attempt", e);
    }
  }

  /** Empty when missing, malformed, tampered, sealed with another secret, or expired. */
  public Optional<Attempt> open(String sealed) {
    if (sealed == null || sealed.isEmpty()) return Optional.empty();
    try {
      byte[] raw = Base64.getUrlDecoder().decode(sealed);
      if (raw.length <= IV_BYTES + TAG_BITS / 8) return Optional.empty();
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, raw, 0, IV_BYTES));
      String plain =
          new String(cipher.doFinal(raw, IV_BYTES, raw.length - IV_BYTES), StandardCharsets.UTF_8);
      String[] p = plain.split(SEP, -1);
      if (p.length != 5) return Optional.empty();
      Attempt a = new Attempt(p[0], p[1], p[2], p[3], Instant.parse(p[4]));
      return a.expiresAt().isAfter(clock.instant()) ? Optional.of(a) : Optional.empty();
    } catch (GeneralSecurityException | RuntimeException e) {
      return Optional.empty();
    }
  }

  private static byte[] sha256(String s) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }
}
