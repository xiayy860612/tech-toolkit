package tech.toolkit.platform.session;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Optional;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;
import tech.toolkit.platform.audit.TokenRejectedListener;
import tech.toolkit.platform.audit.TokenRejectionReason;

/**
 * Authenticates {@code Authorization: Session <id>}: resolves the session (timeouts, refresh),
 * validates the stored access token with the production validators, and exposes it as a {@link Jwt}
 * principal. Requests without a Session header continue unauthenticated.
 */
public class SessionAuthenticationFilter extends OncePerRequestFilter {

  private final SessionService sessions;
  private final JwtDecoder decoder;
  private final TokenRejectedListener listener;

  public SessionAuthenticationFilter(
      SessionService sessions, JwtDecoder decoder, TokenRejectedListener listener) {
    this.sessions = sessions;
    this.decoder = decoder;
    this.listener = listener;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return request.getRequestURI().startsWith("/api/v1/oidc/");
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    Optional<String> id = SessionHeader.parse(request.getHeader(HttpHeaders.AUTHORIZATION));
    if (id.isEmpty()) {
      chain.doFilter(request, response);
      return;
    }
    Session session;
    try {
      session = sessions.authenticate(id.get());
    } catch (SessionException e) {
      if (e.kind() == SessionException.Kind.UNAUTHENTICATED) {
        listener.onRejected(TokenRejectionReason.SESSION);
        Problems.write(response, HttpStatus.UNAUTHORIZED);
      } else {
        Problems.write(response, HttpStatus.BAD_GATEWAY);
      }
      return;
    }
    Jwt jwt;
    try {
      jwt = decoder.decode(session.accessToken());
    } catch (BadJwtException e) {
      listener.onRejected(TokenRejectedListener.classify(e));
      sessions.destroy(id.get());
      Problems.write(response, HttpStatus.UNAUTHORIZED);
      return;
    } catch (JwtException e) {
      Problems.write(response, HttpStatus.BAD_GATEWAY);
      return;
    }
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(new JwtAuthenticationToken(jwt, List.of()));
    SecurityContextHolder.setContext(context);
    chain.doFilter(request, response);
  }
}
