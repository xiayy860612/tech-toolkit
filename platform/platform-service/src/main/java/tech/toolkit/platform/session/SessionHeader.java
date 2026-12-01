package tech.toolkit.platform.session;

import java.util.Optional;

/** Reads the session id from {@code Authorization: Session <id>}. */
public final class SessionHeader {

  private static final String SCHEME = "session ";

  private SessionHeader() {}

  public static Optional<String> parse(String authorization) {
    if (authorization == null || authorization.length() <= SCHEME.length()) {
      return Optional.empty();
    }
    if (!authorization.regionMatches(true, 0, SCHEME, 0, SCHEME.length())) {
      return Optional.empty();
    }
    String id = authorization.substring(SCHEME.length()).strip();
    return id.isEmpty() || id.contains(" ") ? Optional.empty() : Optional.of(id);
  }
}
