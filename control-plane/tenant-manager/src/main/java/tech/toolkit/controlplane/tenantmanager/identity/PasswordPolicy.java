package tech.toolkit.controlplane.tenantmanager.identity;

import java.nio.charset.StandardCharsets;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;

/** BCrypt only uses the first 72 bytes, so longer passwords are rejected instead of truncated. */
final class PasswordPolicy {

  private static final int MIN_LENGTH = 12;
  private static final int MAX_BYTES = 72;

  private PasswordPolicy() {}

  /** Returns the password unchanged; the message never echoes it. */
  static String requireValid(String password) {
    if (password == null
        || password.length() < MIN_LENGTH
        || password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
      throw new InvalidRequestException("密码需至少 12 个字符，且不超过 72 字节");
    }
    return password;
  }
}
