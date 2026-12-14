package tech.toolkit.controlplane.tenantmanager.api;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tech.toolkit.controlplane.tenantmanager.api.UserDtos.MeView;
import tech.toolkit.controlplane.tenantmanager.config.PlatformPrincipal;

@RestController
@RequestMapping("/api/v1/me")
class MeController {

  @GetMapping
  MeView me(@AuthenticationPrincipal PlatformPrincipal principal) {
    return new MeView(
        principal.id(),
        principal.username(),
        principal.displayName(),
        UserDtos.names(principal.roles()),
        UserDtos.permissionNames(principal.permissions()));
  }
}
