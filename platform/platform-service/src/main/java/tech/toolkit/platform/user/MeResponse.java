package tech.toolkit.platform.user;

import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Current-user view derived from validated access token claims ({@code GET /api/v1/me}). Display
 * only; nothing is stored.
 *
 * @param displayName {@code name} when non-blank, else the username; never empty
 * @param initial first Unicode code point of {@code displayName} (1-4 chars, safe for emoji/CJK)
 */
public record MeResponse(
    String sub, String username, String displayName, String email, String initial) {

  /**
   * Redacted: framework TRACE logging stringifies response bodies, and claims are personal data.
   */
  @Override
  public String toString() {
    return "MeResponse[redacted]";
  }

  public static MeResponse from(Jwt jwt) {
    String sub = jwt.getSubject();
    String username = firstNonBlank(jwt.getClaimAsString("preferred_username"), sub);
    String displayName = firstNonBlank(jwt.getClaimAsString("name"), username);
    String email = firstNonBlank(jwt.getClaimAsString("email"), null);
    return new MeResponse(sub, username, displayName, email, initialOf(displayName));
  }

  private static String initialOf(String displayName) {
    int firstCodePoint = displayName.codePointAt(0);
    return new String(Character.toChars(firstCodePoint));
  }

  private static String firstNonBlank(String preferred, String fallback) {
    return preferred != null && !preferred.isBlank() ? preferred.strip() : fallback;
  }
}
