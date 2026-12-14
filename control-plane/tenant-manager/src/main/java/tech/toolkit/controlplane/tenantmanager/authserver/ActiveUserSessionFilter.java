package tech.toolkit.controlplane.tenantmanager.authserver;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.filter.OncePerRequestFilter;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;

/**
 * A login session outlives the account behind it: without this check a user disabled after signing
 * in could still get a new authorization code from the live session. On every authorization-server
 * request, a session whose user is gone or no longer ACTIVE is ended, so the request is handled as
 * anonymous and sent to the login page (which refuses a disabled account).
 */
public class ActiveUserSessionFilter extends OncePerRequestFilter {

  private final UserService users;

  public ActiveUserSessionFilter(UserService users) {
    this.users = users;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null
        && authentication.getPrincipal() instanceof UserDetails details
        && !isActive(details.getUsername())) {
      SecurityContextHolder.clearContext();
      HttpSession session = request.getSession(false);
      if (session != null) {
        session.invalidate();
      }
    }
    chain.doFilter(request, response);
  }

  private boolean isActive(String principalName) {
    try {
      return users.get(UUID.fromString(principalName)).getStatus() == UserStatus.ACTIVE;
    } catch (IllegalArgumentException | NotFoundException e) {
      return false;
    }
  }
}
