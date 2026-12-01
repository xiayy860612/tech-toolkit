package tech.toolkit.platform.oidc;

import java.util.Map;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Anonymous OIDC endpoints for platform-web (internal network only). Request records redact
 * themselves: they carry codes and tokens.
 */
@RestController
@RequestMapping("/api/v1/oidc")
public class OidcController {

  private final OidcClientService service;

  public OidcController(OidcClientService service) {
    this.service = service;
  }

  public record LoginRequest(String redirectUri) {}

  public record TokenRequest(String attempt, String code, String state) {
    @Override
    public String toString() {
      return "TokenRequest[redacted]";
    }
  }

  public record RefreshRequest(String refreshToken) {
    @Override
    public String toString() {
      return "RefreshRequest[redacted]";
    }
  }

  public record LogoutRequest(String postLogoutRedirectUri, String idToken) {
    @Override
    public String toString() {
      return "LogoutRequest[redacted]";
    }
  }

  @PostMapping("/login")
  public LoginStart login(@RequestBody LoginRequest request) {
    return service.startLogin(request.redirectUri());
  }

  @PostMapping("/token")
  public TokenSet token(@RequestBody TokenRequest request) {
    return service.exchange(request.attempt(), request.code(), request.state());
  }

  @PostMapping("/refresh")
  public TokenSet refresh(@RequestBody RefreshRequest request) {
    return service.refresh(request.refreshToken());
  }

  @PostMapping("/logout-url")
  public Map<String, String> logoutUrl(@RequestBody LogoutRequest request) {
    return Map.of("url", service.logoutUrl(request.postLogoutRedirectUri(), request.idToken()));
  }
}
