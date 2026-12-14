package tech.toolkit.controlplane.tenantmanager.role;

import java.util.Collection;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.identity.UserAccessRevoked;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;

/**
 * Platform role assignments. A transaction-scoped advisory lock serialises every change that could
 * remove an active PLATFORM_ADMIN, so two concurrent requests can never leave the platform without
 * one.
 */
@Service
@Transactional
public class RoleService {

  private static final long ADMIN_LOCK_KEY = 481_300_017L;
  private static final String LAST_ADMIN = "至少需要保留一个启用的 PLATFORM_ADMIN";

  private final JdbcTemplate jdbc;
  private final UserService users;
  private final ApplicationEventPublisher events;

  RoleService(JdbcTemplate jdbc, UserService users, ApplicationEventPublisher events) {
    this.jdbc = jdbc;
    this.users = users;
    this.events = events;
  }

  @Transactional(readOnly = true)
  public Set<PlatformRole> rolesOf(UUID userId) {
    return rolesOf(List.of(userId)).getOrDefault(userId, Set.of());
  }

  /** Users without any role are absent from the result. */
  @Transactional(readOnly = true)
  public Map<UUID, Set<PlatformRole>> rolesOf(Collection<UUID> userIds) {
    Map<UUID, Set<PlatformRole>> result = new HashMap<>();
    if (userIds.isEmpty()) {
      return result;
    }
    String placeholders = userIds.stream().map(id -> "?").collect(Collectors.joining(","));
    jdbc.query(
        "select user_id, role from platform_user_role where user_id in (" + placeholders + ")",
        rs -> {
          result
              .computeIfAbsent(
                  rs.getObject("user_id", UUID.class), id -> EnumSet.noneOf(PlatformRole.class))
              .add(PlatformRole.valueOf(rs.getString("role")));
        },
        userIds.toArray());
    return result;
  }

  @Transactional(readOnly = true)
  public Set<Permission> permissionsOf(UUID userId) {
    return PlatformRole.permissionsOf(rolesOf(userId));
  }

  /** Replaces the user's roles with exactly {@code wanted}. */
  public void setRoles(UUID userId, Set<PlatformRole> wanted) {
    users.get(userId);
    lockAdmins();
    Set<PlatformRole> current = rolesOf(userId);
    boolean losesAdmin =
        current.contains(PlatformRole.PLATFORM_ADMIN)
            && !wanted.contains(PlatformRole.PLATFORM_ADMIN);
    if (losesAdmin && isActiveAdmin(userId) && otherActiveAdmins(userId) == 0) {
      throw new ConflictException(LAST_ADMIN);
    }
    jdbc.update("delete from platform_user_role where user_id = ?", userId);
    for (PlatformRole role : wanted) {
      jdbc.update(
          "insert into platform_user_role (user_id, role) values (?, ?)", userId, role.name());
    }
    boolean removedSomething = current.stream().anyMatch(role -> !wanted.contains(role));
    if (removedSomething) {
      events.publishEvent(new UserAccessRevoked(userId));
    }
  }

  /** Call before disabling a user; fails when that user is the last active PLATFORM_ADMIN. */
  public void assertNotLastActiveAdmin(UUID userId) {
    lockAdmins();
    if (isActiveAdmin(userId) && otherActiveAdmins(userId) == 0) {
      throw new ConflictException(LAST_ADMIN);
    }
  }

  private void lockAdmins() {
    jdbc.queryForList("select pg_advisory_xact_lock(?)::text", String.class, ADMIN_LOCK_KEY);
  }

  private boolean isActiveAdmin(UUID userId) {
    Integer count =
        jdbc.queryForObject(
            "select count(*) from platform_user_role r join users u on u.id = r.user_id"
                + " where r.role = 'PLATFORM_ADMIN' and u.status = 'ACTIVE' and r.user_id = ?",
            Integer.class,
            userId);
    return count != null && count > 0;
  }

  private int otherActiveAdmins(UUID userId) {
    Integer count =
        jdbc.queryForObject(
            "select count(*) from platform_user_role r join users u on u.id = r.user_id"
                + " where r.role = 'PLATFORM_ADMIN' and u.status = 'ACTIVE' and r.user_id <> ?",
            Integer.class,
            userId);
    return count == null ? 0 : count;
  }
}
