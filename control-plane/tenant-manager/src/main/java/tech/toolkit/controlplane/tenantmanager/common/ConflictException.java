package tech.toolkit.controlplane.tenantmanager.common;

/** The request conflicts with current state (maps to HTTP 409). */
public class ConflictException extends RuntimeException {

  public ConflictException(String message) {
    super(message);
  }
}
