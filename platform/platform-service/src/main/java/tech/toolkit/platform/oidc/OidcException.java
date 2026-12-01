package tech.toolkit.platform.oidc;

/** Failure of an OIDC operation; carries only a coarse kind, never tokens or IdP bodies. */
public class OidcException extends RuntimeException {

  /** BAD_REQUEST: caller error (400). REJECTED: IdP refused credentials (401). UNAVAILABLE: 502. */
  public enum Kind {
    BAD_REQUEST,
    REJECTED,
    UNAVAILABLE
  }

  private final Kind kind;

  public OidcException(Kind kind) {
    super(kind.name());
    this.kind = kind;
  }

  public Kind kind() {
    return kind;
  }
}
