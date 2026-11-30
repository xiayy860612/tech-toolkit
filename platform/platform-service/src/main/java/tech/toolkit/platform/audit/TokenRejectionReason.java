package tech.toolkit.platform.audit;

import java.util.Arrays;

/** Why a bearer token was refused. Only this code is ever logged, never the token itself. */
public enum TokenRejectionReason {
  EXPIRED("expired"),
  BAD_ISSUER("bad_issuer"),
  BAD_AZP("bad_azp"),
  BAD_SIGNATURE("bad_signature"),
  MISSING("missing");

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
