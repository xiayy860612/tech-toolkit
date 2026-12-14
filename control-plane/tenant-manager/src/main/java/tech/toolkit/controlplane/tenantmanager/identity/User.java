package tech.toolkit.controlplane.tenantmanager.identity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
public class User {

  @Id private UUID id;

  @Column(nullable = false)
  private String username;

  @Column(name = "username_key", nullable = false)
  private String usernameKey;

  @Column(nullable = false)
  private String email;

  @Column(name = "email_key", nullable = false)
  private String emailKey;

  @Column(name = "display_name", nullable = false)
  private String displayName;

  @Column(name = "password_hash", nullable = false)
  private String passwordHash;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private UserStatus status;

  @Column(name = "failed_attempts", nullable = false)
  private int failedAttempts;

  @Column(name = "locked_until")
  private Instant lockedUntil;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected User() {}

  User(String username, String email, String displayName, String passwordHash, Instant now) {
    this.id = UUID.randomUUID();
    this.status = UserStatus.ACTIVE;
    this.createdAt = now;
    rename(username, now);
    changeEmail(email, now);
    this.displayName = displayName;
    this.passwordHash = passwordHash;
    this.updatedAt = now;
  }

  void rename(String newUsername, Instant now) {
    this.username = newUsername;
    this.usernameKey = UserNames.key(newUsername);
    this.updatedAt = now;
  }

  void changeEmail(String newEmail, Instant now) {
    this.email = newEmail;
    this.emailKey = UserNames.key(newEmail);
    this.updatedAt = now;
  }

  void changeDisplayName(String newDisplayName, Instant now) {
    this.displayName = newDisplayName;
    this.updatedAt = now;
  }

  void changePasswordHash(String newHash, Instant now) {
    this.passwordHash = newHash;
    this.updatedAt = now;
  }

  void changeStatus(UserStatus newStatus, Instant now) {
    this.status = newStatus;
    this.updatedAt = now;
  }

  /** Counts a wrong password; a lock that already ended starts a fresh count. */
  void registerLoginFailure(int maxFailures, Duration lockDuration, Instant now) {
    if (lockedUntil != null && !lockedUntil.isAfter(now)) {
      failedAttempts = 0;
      lockedUntil = null;
    }
    failedAttempts++;
    if (failedAttempts >= maxFailures) {
      lockedUntil = now.plus(lockDuration);
    }
  }

  void clearLoginFailures() {
    failedAttempts = 0;
    lockedUntil = null;
  }

  public UUID getId() {
    return id;
  }

  public String getUsername() {
    return username;
  }

  public String getUsernameKey() {
    return usernameKey;
  }

  public String getEmail() {
    return email;
  }

  public String getEmailKey() {
    return emailKey;
  }

  public String getDisplayName() {
    return displayName;
  }

  public String getPasswordHash() {
    return passwordHash;
  }

  public UserStatus getStatus() {
    return status;
  }

  public int getFailedAttempts() {
    return failedAttempts;
  }

  public Instant getLockedUntil() {
    return lockedUntil;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  /** Deliberately omits email, display name and password hash. */
  @Override
  public String toString() {
    return "User[id=" + id + ", status=" + status + "]";
  }
}
