package tech.toolkit.platform.audit;

import java.util.Arrays;

/**
 * Why a request was refused. Only this code is ever logged, never a token or session id. {@code
 * SESSION}: the session id was unknown, expired or destroyed.
 */
public enum TokenRejectionReason {
  EXPIRED("expired"),
  BAD_ISSUER("bad_issuer"),
  BAD_AZP("bad_azp"),
  BAD_SIGNATURE("bad_signature"),
  MISSING("missing"),
  SESSION("session");

  private final String code;

  TokenRejectionReason(String code) {
    this.code = code;
  }

  public String code() {
    return code;
  }

  /**
   * Maps a validator error code to a reason; anything unrecognised (malformed, unverifiable) is a
   * bad signature.
   */
  public static TokenRejectionReason fromCode(String code) {
    return Arrays.stream(values())
        .filter(r -> r.code.equals(code))
        .findFirst()
        .orElse(BAD_SIGNATURE);
  }
}
