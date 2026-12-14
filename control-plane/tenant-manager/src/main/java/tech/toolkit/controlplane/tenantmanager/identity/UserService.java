package tech.toolkit.controlplane.tenantmanager.identity;

import jakarta.persistence.criteria.Predicate;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.common.Like;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;

@Service
@Transactional
public class UserService {

  private final UserRepository users;
  private final PasswordEncoder encoder;
  private final Clock clock;
  private final ApplicationEventPublisher events;

  UserService(
      UserRepository users,
      PasswordEncoder encoder,
      Clock clock,
      ApplicationEventPublisher events) {
    this.users = users;
    this.encoder = encoder;
    this.clock = clock;
    this.events = events;
  }

  public User create(CreateUser command) {
    String username = UserNames.requireValidUsername(command.username());
    String email = UserNames.requireValidEmail(command.email());
    String displayName = UserNames.requireValidDisplayName(command.displayName());
    String hash = encoder.encode(PasswordPolicy.requireValid(command.password()));

    requireUsernameFree(username, null);
    requireEmailFree(email, null);
    return save(new User(username, email, displayName, hash, clock.instant()));
  }

  @Transactional(readOnly = true)
  public Optional<User> findByLogin(String login) {
    if (login == null || login.isBlank()) {
      return Optional.empty();
    }
    String key = UserNames.key(login);
    return key.contains("@") ? users.findByEmailKey(key) : users.findByUsernameKey(key);
  }

  @Transactional(readOnly = true)
  public long count() {
    return users.count();
  }

  @Transactional(readOnly = true)
  public User get(UUID id) {
    return users.findById(id).orElseThrow(() -> new NotFoundException("用户不存在"));
  }

  public User update(UUID id, UpdateUser command) {
    User user = get(id);
    if (command.username() != null) {
      String username = UserNames.requireValidUsername(command.username());
      requireUsernameFree(username, user);
      user.rename(username, clock.instant());
    }
    if (command.email() != null) {
      String email = UserNames.requireValidEmail(command.email());
      requireEmailFree(email, user);
      user.changeEmail(email, clock.instant());
    }
    if (command.displayName() != null) {
      user.changeDisplayName(
          UserNames.requireValidDisplayName(command.displayName()), clock.instant());
    }
    return save(user);
  }

  public User setStatus(UUID id, UserStatus status) {
    User user = get(id);
    if (user.getStatus() == status) {
      return user;
    }
    user.changeStatus(status, clock.instant());
    User saved = save(user);
    if (status == UserStatus.DISABLED) {
      events.publishEvent(new UserAccessRevoked(id));
    }
    return saved;
  }

  public void resetPassword(UUID id, String newPassword) {
    String hash = encoder.encode(PasswordPolicy.requireValid(newPassword));
    User user = get(id);
    user.changePasswordHash(hash, clock.instant());
    save(user);
    events.publishEvent(new UserAccessRevoked(id));
  }

  /** Called after a wrong password. Unknown logins are ignored so they reveal nothing. */
  public void recordLoginFailure(String login, int maxFailures, Duration lockDuration) {
    findByLogin(login)
        .ifPresent(user -> user.registerLoginFailure(maxFailures, lockDuration, clock.instant()));
  }

  public void recordLoginSuccess(UUID id) {
    users.findById(id).ifPresent(User::clearLoginFailures);
  }

  @Transactional(readOnly = true)
  public Page<User> list(String query, UserStatus status, Pageable pageable) {
    Specification<User> spec =
        (root, cq, cb) -> {
          List<Predicate> predicates = new ArrayList<>();
          if (status != null) {
            predicates.add(cb.equal(root.get("status"), status));
          }
          if (query != null && !query.isBlank()) {
            String pattern = Like.contains(query);
            predicates.add(
                cb.or(
                    cb.like(root.get("usernameKey"), pattern, Like.ESCAPE),
                    cb.like(root.get("emailKey"), pattern, Like.ESCAPE),
                    cb.like(cb.lower(root.get("displayName")), pattern, Like.ESCAPE)));
          }
          return cb.and(predicates.toArray(new Predicate[0]));
        };
    return users.findAll(spec, pageable);
  }

  private void requireUsernameFree(String username, User self) {
    users
        .findByUsernameKey(UserNames.key(username))
        .filter(found -> self == null || !found.getId().equals(self.getId()))
        .ifPresent(
            found -> {
              throw new ConflictException("用户名已被使用");
            });
  }

  private void requireEmailFree(String email, User self) {
    users
        .findByEmailKey(UserNames.key(email))
        .filter(found -> self == null || !found.getId().equals(self.getId()))
        .ifPresent(
            found -> {
              throw new ConflictException("邮箱已被使用");
            });
  }

  private User save(User user) {
    try {
      return users.saveAndFlush(user);
    } catch (DataIntegrityViolationException race) {
      throw new ConflictException("用户名或邮箱已被使用");
    }
  }
}
