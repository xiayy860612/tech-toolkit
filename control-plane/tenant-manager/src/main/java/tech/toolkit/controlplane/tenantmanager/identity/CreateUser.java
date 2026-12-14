package tech.toolkit.controlplane.tenantmanager.identity;

public record CreateUser(String username, String email, String displayName, String password) {

  /** Keeps the password out of logs. */
  @Override
  public String toString() {
    return "CreateUser[username=" + username + "]";
  }
}
