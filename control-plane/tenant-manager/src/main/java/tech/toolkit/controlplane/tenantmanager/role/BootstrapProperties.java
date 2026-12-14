package tech.toolkit.controlplane.tenantmanager.role;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Optional first-admin seed; all three values come from the environment, never from the repo. */
@ConfigurationProperties("tenant-manager.bootstrap.admin")
public record BootstrapProperties(String username, String email, String password) {

  @Override
  public String toString() {
    return "BootstrapProperties[username=" + username + "]";
  }
}
