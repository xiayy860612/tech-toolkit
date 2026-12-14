package tech.toolkit.controlplane.tenantmanager.common;

/** The request is malformed or violates a field rule (maps to HTTP 400). Never echo secrets. */
public class InvalidRequestException extends RuntimeException {

  public InvalidRequestException(String message) {
    super(message);
  }
}
