package tech.toolkit.platform.oidc;

import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tech.toolkit.platform.session.Session;
import tech.toolkit.platform.session.SessionException;
import tech.toolkit.platform.session.SessionHeader;
import tech.toolkit.platform.session.SessionService;

/**
 * Anonymous OIDC endpoints for platform-web (internal network only). Request records redact
 * themselves: they carry codes and tokens.
 */
@RestController
@RequestMapping("/api/v1/oidc")
public class OidcController {

  private final OidcClientService service;
  private final SessionService sessions;

  public OidcController(OidcClientService service, SessionService sessions) {
    this.service = service;
    this.sessions = sessions;
  }

  public record LoginRequest(String redirectUri) {}

  public record SessionRequest(String attempt, String code, String state) {
    @Override
    public String toString() {
      return "SessionRequest[redacted]";
    }
  }

  public record SessionCreated(String sessionId, String sub) {
    @Override
    public String toString() {
      return "SessionCreated[redacted]";
    }
  }

  public record LogoutRequest(String postLogoutRedirectUri) {}

  @PostMapping("/login")
  public LoginStart login(@RequestBody LoginRequest request) {
    return service.startLogin(request.redirectUri());
  }

  @PostMapping("/session")
  public SessionCreated createSession(@RequestBody SessionRequest request) {
    TokenSet t = service.exchange(request.attempt(), request.code(), request.state());
    String id =
        sessions.create(t.sub(), t.accessToken(), t.refreshToken(), t.idToken(), t.expiresIn());
    return new SessionCreated(id, t.sub());
  }

  @PostMapping("/logout")
  public Map<String, String> logout(
      @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
      @RequestBody LogoutRequest request) {
    String sessionId =
        SessionHeader.parse(authorization)
            .orElseThrow(() -> new SessionException(SessionException.Kind.UNAUTHENTICATED));
    String idToken = sessions.find(sessionId).map(Session::idToken).orElse(null);
    String url = service.logoutUrl(request.postLogoutRedirectUri(), idToken);
    sessions.destroy(sessionId);
    return Map.of("url", url);
  }
}
