package tech.toolkit.controlplane.tenantmanager.identity;

import java.util.Locale;
import java.util.regex.Pattern;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;

/** Normalisation and validation of username, email and display name. */
final class UserNames {

  private static final Pattern USERNAME = Pattern.compile("^[A-Za-z0-9._-]{3,64}$");
  private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s.]+(\\.[^@\\s.]+)+$");
  private static final int EMAIL_MAX = 254;
  private static final int DISPLAY_NAME_MAX = 100;

  private UserNames() {}

  /** Case-insensitive uniqueness key. */
  static String key(String value) {
    return value.trim().toLowerCase(Locale.ROOT);
  }

  static String requireValidUsername(String username) {
    if (username == null || !USERNAME.matcher(username).matches()) {
      throw new InvalidRequestException("用户名需为 3–64 位字母、数字、点、下划线或连字符，且不得包含 @");
    }
    return username;
  }

  static String requireValidEmail(String email) {
    String trimmed = email == null ? "" : email.trim();
    if (trimmed.length() > EMAIL_MAX || !EMAIL.matcher(trimmed).matches()) {
      throw new InvalidRequestException("邮箱格式不正确");
    }
    return trimmed;
  }

  static String requireValidDisplayName(String displayName) {
    String trimmed = displayName == null ? "" : displayName.trim();
    if (trimmed.isEmpty() || trimmed.length() > DISPLAY_NAME_MAX) {
      throw new InvalidRequestException("显示名需为 1–100 个字符");
    }
    return trimmed;
  }
}
