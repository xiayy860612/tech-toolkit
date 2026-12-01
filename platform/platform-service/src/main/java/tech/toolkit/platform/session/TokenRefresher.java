package tech.toolkit.platform.session;

/**
 * Port to the IdP's refresh-token grant. Throws {@link SessionException}: UNAUTHENTICATED when the
 * IdP rejects the refresh token, UNAVAILABLE when it cannot be reached.
 */
@FunctionalInterface
public interface TokenRefresher {

  RefreshedTokens refresh(String refreshToken);
}
