package tech.toolkit.controlplane.tenantmanager.support;

import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tech.toolkit.controlplane.tenantmanager.identity.CreateUser;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;

/** Full application context on a real Postgres, with throwaway keys and a movable clock. */
@SpringBootTest
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@Import({PostgresTestConfig.class, TestClockConfig.class})
public abstract class IntegrationTestBase {

  public static final String PASSWORD = "correct-horse-battery";

  @Autowired protected UserService userService;
  @Autowired protected org.springframework.jdbc.core.JdbcTemplate jdbc;

  /** Other tests leave admins behind; last-admin tests start from a known state. */
  protected void clearAdmins() {
    jdbc.update("delete from platform_user_role where role = 'PLATFORM_ADMIN'");
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("tenant-manager.issuer-uri", () -> "http://localhost:9000");
    registry.add("tenant-manager.jwk.private-pem", TestKeys::privatePem);
    registry.add("tenant-manager.jwk.public-pem", TestKeys::publicPem);
    registry.add("tenant-manager.client.id", () -> OidcFlow.CLIENT_ID);
    registry.add("tenant-manager.client.secret", () -> OidcFlow.CLIENT_SECRET);
    registry.add("tenant-manager.client.redirect-uris", () -> OidcFlow.REDIRECT_URI);
    registry.add("tenant-manager.client.post-logout-redirect-uris", () -> OidcFlow.POST_LOGOUT_URI);
    registry.add("tenant-manager.login.max-failures", () -> "3");
    registry.add("tenant-manager.login.lock-duration", () -> "15m");
    registry.add("tenant-manager.password.bcrypt-strength", () -> "4");
  }

  /** A fresh, uniquely named active user, so tests never need to clean up. */
  protected User newUser(String prefix) {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    return userService.create(
        new CreateUser(
            prefix + "-" + suffix, prefix + "-" + suffix + "@example.com", prefix, PASSWORD));
  }
}
