package tech.toolkit.controlplane.tenantmanager.role;

import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import tech.toolkit.controlplane.tenantmanager.identity.CreateUser;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;

/** Creates the first PLATFORM_ADMIN from the environment, once, and only on an empty user table. */
@Component
class BootstrapAdmin implements ApplicationRunner {

  private static final Logger log = LoggerFactory.getLogger(BootstrapAdmin.class);

  private final UserService users;
  private final RoleService roles;
  private final BootstrapProperties properties;

  BootstrapAdmin(UserService users, RoleService roles, BootstrapProperties properties) {
    this.users = users;
    this.roles = roles;
    this.properties = properties;
  }

  @Override
  public void run(ApplicationArguments args) {
    boolean hasUsername = hasText(properties.username());
    boolean hasEmail = hasText(properties.email());
    boolean hasPassword = hasText(properties.password());
    if (!hasUsername && !hasEmail && !hasPassword) {
      return;
    }
    if (!(hasUsername && hasEmail && hasPassword)) {
      throw new IllegalStateException("引导管理员需要同时配置用户名、邮箱和密码");
    }
    if (users.count() > 0) {
      return;
    }
    User admin =
        users.create(
            new CreateUser(
                properties.username(), properties.email(), "Administrator", properties.password()));
    roles.setRoles(admin.getId(), Set.of(PlatformRole.PLATFORM_ADMIN));
    log.info("Bootstrapped the first platform admin, id={}", admin.getId());
  }

  private static boolean hasText(String value) {
    return value != null && !value.isBlank();
  }
}
