package tech.toolkit.controlplane.tenantmanager.audit;

import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * One line per state-changing admin action: who (actor id), what (action), on which id. Only ids
 * are recorded, never usernames, emails, names or anything secret.
 */
@Component
public class AuditLog {

  private static final Logger log = LoggerFactory.getLogger("audit");

  public void record(UUID actor, String action, UUID target) {
    log.info("audit actor={} action={} target={}", actor, action, target);
  }

  /** For actions that link two things, e.g. a member to a tenant. */
  public void record(UUID actor, String action, UUID target, UUID related) {
    log.info("audit actor={} action={} target={} related={}", actor, action, target, related);
  }
}
