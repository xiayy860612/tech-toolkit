package tech.toolkit.platform.oidc;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import tech.toolkit.platform.session.Problems;
import tech.toolkit.platform.session.SessionException;

/** RFC 9457 problem+json for the OIDC endpoints: status and title only, no internals. */
@RestControllerAdvice(assignableTypes = OidcController.class)
class OidcExceptionHandler {

  @ExceptionHandler(OidcException.class)
  ResponseEntity<String> oidc(OidcException e) {
    return problem(
        switch (e.kind()) {
          case BAD_REQUEST -> HttpStatus.BAD_REQUEST;
          case REJECTED -> HttpStatus.UNAUTHORIZED;
          case UNAVAILABLE -> HttpStatus.BAD_GATEWAY;
        });
  }

  @ExceptionHandler(SessionException.class)
  ResponseEntity<String> session(SessionException e) {
    return e.kind() == SessionException.Kind.UNAUTHENTICATED
        ? problem(HttpStatus.UNAUTHORIZED)
        : problem(HttpStatus.BAD_GATEWAY);
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<String> unreadable() {
    return problem(HttpStatus.BAD_REQUEST);
  }

  private static ResponseEntity<String> problem(HttpStatus status) {
    ResponseEntity.BodyBuilder builder =
        ResponseEntity.status(status).contentType(MediaType.APPLICATION_PROBLEM_JSON);
    if (status == HttpStatus.UNAUTHORIZED) {
      builder.header(HttpHeaders.WWW_AUTHENTICATE, Problems.SESSION_SCHEME);
    }
    return builder.body(Problems.body(status));
  }
}
