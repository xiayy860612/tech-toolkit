package tech.toolkit.platform.session;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;

/** RFC 9457 problem+json bodies: status and title only, never tokens or internals. */
public final class Problems {

  public static final String SESSION_SCHEME = "Session";

  private Problems() {}

  public static void write(HttpServletResponse response, HttpStatus status) throws IOException {
    response.setStatus(status.value());
    if (status == HttpStatus.UNAUTHORIZED) {
      response.setHeader(HttpHeaders.WWW_AUTHENTICATE, SESSION_SCHEME);
    }
    response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
    response.getWriter().write(body(status));
  }

  public static String body(HttpStatus status) {
    return "{\"type\":\"about:blank\",\"title\":\""
        + status.getReasonPhrase()
        + "\",\"status\":"
        + status.value()
        + "}";
  }
}
