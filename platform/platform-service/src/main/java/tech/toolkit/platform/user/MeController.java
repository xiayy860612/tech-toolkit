package tech.toolkit.platform.user;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class MeController {

  @GetMapping("/api/v1/me")
  public MeResponse me(@AuthenticationPrincipal Jwt jwt) {
    return MeResponse.from(jwt);
  }
}
