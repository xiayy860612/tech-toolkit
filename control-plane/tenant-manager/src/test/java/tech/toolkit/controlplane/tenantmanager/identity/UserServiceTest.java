package tech.toolkit.controlplane.tenantmanager.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.annotation.Transactional;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;
import tech.toolkit.controlplane.tenantmanager.common.NotFoundException;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;

@RecordApplicationEvents
@Transactional
class UserServiceTest extends IntegrationTestBase {

  @Autowired UserService users;
  @Autowired PasswordEncoder encoder;
  @Autowired ApplicationEvents events;

  private User alice() {
    return users.create(new CreateUser("Alice", "Alice@Example.com", "Alice A", PASSWORD));
  }

  @Test
  void createStoresHashedPasswordAndActiveStatus() {
    User u = alice();

    assertThat(u.getId()).isNotNull();
    assertThat(u.getUsername()).isEqualTo("Alice");
    assertThat(u.getEmail()).isEqualTo("Alice@Example.com");
    assertThat(u.getStatus()).isEqualTo(UserStatus.ACTIVE);
    assertThat(u.getPasswordHash()).isNotEqualTo(PASSWORD).startsWith("$2");
    assertThat(encoder.matches(PASSWORD, u.getPasswordHash())).isTrue();
    assertThat(u.getCreatedAt()).isNotNull();
  }

  @Test
  void duplicateUsernameIgnoringCaseIsConflict() {
    alice();
    assertThatThrownBy(
            () -> users.create(new CreateUser("ALICE", "other@example.com", "X", PASSWORD)))
        .isInstanceOf(ConflictException.class);
  }

  @Test
  void duplicateEmailIgnoringCaseIsConflict() {
    alice();
    assertThatThrownBy(
            () -> users.create(new CreateUser("bob", "ALICE@EXAMPLE.COM", "Bob", PASSWORD)))
        .isInstanceOf(ConflictException.class);
  }

  @Test
  void invalidInputIsRejected() {
    assertThatThrownBy(() -> users.create(new CreateUser("a@b", "x@example.com", "X", PASSWORD)))
        .isInstanceOf(InvalidRequestException.class);
    assertThatThrownBy(() -> users.create(new CreateUser("carol", "x@example.com", "X", "short")))
        .isInstanceOf(InvalidRequestException.class);
  }

  @Test
  void findByLoginMatchesUsernameOrEmailIgnoringCase() {
    User u = alice();

    assertThat(users.findByLogin("alice")).map(User::getId).contains(u.getId());
    assertThat(users.findByLogin(" ALICE@example.com ")).map(User::getId).contains(u.getId());
    assertThat(users.findByLogin("nobody")).isEmpty();
    assertThat(users.findByLogin("nobody@example.com")).isEmpty();
    assertThat(users.findByLogin(null)).isEmpty();
  }

  @Test
  void getUnknownIdIsNotFound() {
    assertThatThrownBy(() -> users.get(UUID.randomUUID())).isInstanceOf(NotFoundException.class);
  }

  @Test
  void updateChangesProfileAndChecksUniqueness() {
    User a = alice();
    User b = users.create(new CreateUser("bob", "bob@example.com", "Bob", PASSWORD));

    User renamed = users.update(a.getId(), new UpdateUser("alice2", null, "Alice Two"));
    assertThat(renamed.getUsername()).isEqualTo("alice2");
    assertThat(renamed.getEmail()).isEqualTo("Alice@Example.com");
    assertThat(renamed.getDisplayName()).isEqualTo("Alice Two");

    assertThatThrownBy(() -> users.update(b.getId(), new UpdateUser("ALICE2", null, null)))
        .isInstanceOf(ConflictException.class);
    assertThatThrownBy(
            () -> users.update(b.getId(), new UpdateUser(null, "ALICE@example.com", null)))
        .isInstanceOf(ConflictException.class);
  }

  @Test
  void updateKeepingOwnNameIsNotAConflict() {
    User a = alice();
    User same = users.update(a.getId(), new UpdateUser("ALICE", "alice@example.com", null));
    assertThat(same.getUsername()).isEqualTo("ALICE");
  }

  @Test
  void disablingAndEnablingTogglesStatusAndRevokesAccessOnDisable() {
    User a = alice();

    users.setStatus(a.getId(), UserStatus.DISABLED);
    assertThat(users.get(a.getId()).getStatus()).isEqualTo(UserStatus.DISABLED);
    assertThat(events.stream(UserAccessRevoked.class).map(UserAccessRevoked::userId))
        .containsExactly(a.getId());

    users.setStatus(a.getId(), UserStatus.ACTIVE);
    assertThat(users.get(a.getId()).getStatus()).isEqualTo(UserStatus.ACTIVE);
    assertThat(events.stream(UserAccessRevoked.class)).hasSize(1);
  }

  @Test
  void resetPasswordChangesHashAndRevokesAccess() {
    User a = alice();
    String oldHash = a.getPasswordHash();

    users.resetPassword(a.getId(), "another-long-password");

    User reloaded = users.get(a.getId());
    assertThat(reloaded.getPasswordHash()).isNotEqualTo(oldHash);
    assertThat(encoder.matches("another-long-password", reloaded.getPasswordHash())).isTrue();
    assertThat(events.stream(UserAccessRevoked.class).map(UserAccessRevoked::userId))
        .containsExactly(a.getId());
    assertThatThrownBy(() -> users.resetPassword(a.getId(), "short"))
        .isInstanceOf(InvalidRequestException.class);
  }

  @Test
  void listFiltersByQueryAndStatus() {
    User a = alice();
    users.create(new CreateUser("bob", "bob@corp.test", "Robert", PASSWORD));
    users.setStatus(a.getId(), UserStatus.DISABLED);

    assertThat(users.list(null, null, PageRequest.of(0, 10)).getTotalElements())
        .isGreaterThanOrEqualTo(2);
    assertThat(users.list("ROBERT", null, PageRequest.of(0, 10)).getContent())
        .extracting(User::getUsername)
        .containsExactly("bob");
    assertThat(
            users
                .list("alice@example.com", UserStatus.DISABLED, PageRequest.of(0, 10))
                .getContent())
        .extracting(User::getUsername)
        .containsExactly("Alice");
    assertThat(users.list("100%", null, PageRequest.of(0, 10)).getContent()).isEmpty();
  }

  @Test
  void userToStringNeverContainsPasswordHash() {
    User u = alice();
    assertThat(u.toString()).doesNotContain(u.getPasswordHash()).doesNotContain("Example.com");
  }
}
