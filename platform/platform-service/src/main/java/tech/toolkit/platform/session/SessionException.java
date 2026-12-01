package tech.toolkit.platform.session;

/** UNAUTHENTICATED → 401 (no/expired/destroyed session); UNAVAILABLE → 502 (IdP unreachable). */
public class SessionException extends RuntimeException {

  public enum Kind {
    UNAUTHENTICATED,
    UNAVAILABLE
  }

  private final Kind kind;

  public SessionException(Kind kind) {
    super(kind.name());
    this.kind = kind;
  }

  public Kind kind() {
    return kind;
  }
}
