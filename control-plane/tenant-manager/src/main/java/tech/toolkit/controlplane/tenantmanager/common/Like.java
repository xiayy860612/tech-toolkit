package tech.toolkit.controlplane.tenantmanager.common;

import java.util.Locale;

/** Builds a safe, case-insensitive "contains" pattern for SQL LIKE (wildcards are escaped). */
public final class Like {

  public static final char ESCAPE = '\\';

  private Like() {}

  public static String contains(String raw) {
    String escaped =
        raw.trim()
            .toLowerCase(Locale.ROOT)
            .replace("\\", "\\\\")
            .replace("%", "\\%")
            .replace("_", "\\_");
    return "%" + escaped + "%";
  }
}
