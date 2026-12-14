package tech.toolkit.controlplane.tenantmanager.tenant;

import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;
import tech.toolkit.controlplane.tenantmanager.common.Like;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;

@Service
@Transactional
public class TenantService {

  private static final Pattern SLUG = Pattern.compile("^[a-z0-9][a-z0-9-]{1,62}$");
  private static final int MAX_NAME = 100;

  private final TenantRepository tenants;
  private final Clock clock;

  TenantService(TenantRepository tenants, Clock clock) {
    this.tenants = tenants;
    this.clock = clock;
  }

  public Tenant create(CreateTenant command) {
    String slug = command.slug();
    if (slug == null || !SLUG.matcher(slug).matches()) {
      throw new InvalidRequestException("slug 只能包含小写字母、数字和连字符，长度 2–63，且以字母或数字开头");
    }
    String name = requireValidName(command.name());
    if (tenants.existsBySlug(slug)) {
      throw new ConflictException("slug 已被使用");
    }
    try {
      return tenants.saveAndFlush(new Tenant(slug, name, clock.instant()));
    } catch (DataIntegrityViolationException race) {
      throw new ConflictException("slug 已被使用");
    }
  }

  @Transactional(readOnly = true)
  public Tenant get(UUID id) {
    return tenants.findById(id).orElseThrow(() -> new NotFoundException("租户不存在"));
  }

  public Tenant update(UUID id, UpdateTenant command) {
    Tenant tenant = get(id);
    if (command.name() != null) {
      tenant.rename(requireValidName(command.name()), clock.instant());
    }
    return tenants.saveAndFlush(tenant);
  }

  public Tenant setStatus(UUID id, TenantStatus status) {
    if (status == null) {
      throw new InvalidRequestException("缺少字段：status");
    }
    Tenant tenant = get(id);
    if (tenant.getStatus() != status) {
      tenant.changeStatus(status, clock.instant());
      return tenants.saveAndFlush(tenant);
    }
    return tenant;
  }

  @Transactional(readOnly = true)
  public Page<Tenant> list(String query, TenantStatus status, Pageable pageable) {
    Specification<Tenant> spec =
        (root, cq, cb) -> {
          List<Predicate> predicates = new ArrayList<>();
          if (status != null) {
            predicates.add(cb.equal(root.get("status"), status));
          }
          if (query != null && !query.isBlank()) {
            String pattern = Like.contains(query);
            predicates.add(
                cb.or(
                    cb.like(root.get("slug"), pattern, Like.ESCAPE),
                    cb.like(cb.lower(root.get("name")), pattern, Like.ESCAPE)));
          }
          return cb.and(predicates.toArray(new Predicate[0]));
        };
    return tenants.findAll(spec, pageable);
  }

  @Transactional(readOnly = true)
  public List<Tenant> findAllById(Collection<UUID> ids) {
    return tenants.findAllById(ids);
  }

  private static String requireValidName(String raw) {
    String name = raw == null ? "" : raw.trim();
    if (name.isEmpty() || name.length() > MAX_NAME) {
      throw new InvalidRequestException("租户名称不能为空且不超过 " + MAX_NAME + " 个字符");
    }
    return name;
  }
}
