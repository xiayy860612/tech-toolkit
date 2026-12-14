package tech.toolkit.controlplane.tenantmanager.membership;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.tenant.Tenant;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantService;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantStatus;

/** Which users belong to which tenants. Membership is a bare link: no tenant-level role. */
@Service
@Transactional
public class MembershipService {

  private final JdbcTemplate jdbc;
  private final TenantService tenants;
  private final UserService users;
  private final Clock clock;

  MembershipService(JdbcTemplate jdbc, TenantService tenants, UserService users, Clock clock) {
    this.jdbc = jdbc;
    this.tenants = tenants;
    this.users = users;
    this.clock = clock;
  }

  /** Only an ACTIVE user may join an ACTIVE tenant; existing links are never touched by status. */
  public Member add(UUID tenantId, UUID userId) {
    Tenant tenant = tenants.get(tenantId);
    User user = users.get(userId);
    if (tenant.getStatus() != TenantStatus.ACTIVE) {
      throw new ConflictException("租户已停用，不能添加成员");
    }
    if (user.getStatus() != UserStatus.ACTIVE) {
      throw new ConflictException("用户已停用，不能加入租户");
    }
    if (isMember(tenantId, userId)) {
      throw new ConflictException("该用户已是此租户成员");
    }
    Instant now = clock.instant();
    try {
      jdbc.update(
          "insert into tenant_memberships (tenant_id, user_id, created_at) values (?, ?, ?)",
          tenantId,
          userId,
          Timestamp.from(now));
    } catch (DuplicateKeyException race) {
      throw new ConflictException("该用户已是此租户成员");
    }
    return new Member(userId, user.getUsername(), user.getDisplayName(), now);
  }

  public void remove(UUID tenantId, UUID userId) {
    int removed =
        jdbc.update(
            "delete from tenant_memberships where tenant_id = ? and user_id = ?", tenantId, userId);
    if (removed == 0) {
      throw new NotFoundException("该用户不是此租户成员");
    }
  }

  @Transactional(readOnly = true)
  public Page<Member> list(UUID tenantId, Pageable pageable) {
    tenants.get(tenantId);
    Long total =
        jdbc.queryForObject(
            "select count(*) from tenant_memberships where tenant_id = ?", Long.class, tenantId);
    List<Member> items =
        jdbc.query(
            "select m.user_id, u.username, u.display_name, m.created_at"
                + " from tenant_memberships m join users u on u.id = m.user_id"
                + " where m.tenant_id = ? order by m.created_at, m.user_id limit ? offset ?",
            (rs, row) ->
                new Member(
                    rs.getObject("user_id", UUID.class),
                    rs.getString("username"),
                    rs.getString("display_name"),
                    rs.getTimestamp("created_at").toInstant()),
            tenantId,
            pageable.getPageSize(),
            pageable.getOffset());
    return new PageImpl<>(items, pageable, total == null ? 0 : total);
  }

  /** The reverse lookup: every tenant this user belongs to, oldest membership first. */
  @Transactional(readOnly = true)
  public List<Tenant> tenantsOf(UUID userId) {
    users.get(userId);
    List<UUID> ids =
        jdbc.queryForList(
            "select tenant_id from tenant_memberships where user_id = ? order by created_at",
            UUID.class,
            userId);
    List<Tenant> found = tenants.findAllById(ids);
    return ids.stream()
        .map(id -> found.stream().filter(t -> t.getId().equals(id)).findFirst().orElse(null))
        .filter(java.util.Objects::nonNull)
        .toList();
  }

  private boolean isMember(UUID tenantId, UUID userId) {
    Integer count =
        jdbc.queryForObject(
            "select count(*) from tenant_memberships where tenant_id = ? and user_id = ?",
            Integer.class,
            tenantId,
            userId);
    return count != null && count > 0;
  }
}
