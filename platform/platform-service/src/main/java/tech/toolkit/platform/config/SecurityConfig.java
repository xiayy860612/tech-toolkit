package tech.toolkit.platform.config;

import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import tech.toolkit.platform.audit.TokenRejectedListener;

/**
 * Stateless resource server: only {@code Authorization: Bearer} Keycloak JWTs are accepted. There
 * is no login page, session, cookie or CSRF token, so CSRF protection is disabled on purpose.
 */
@Configuration
@EnableConfigurationProperties(PlatformProperties.class)
public class SecurityConfig {

  private static final String PROBLEM_BODY =
      "{\"type\":\"about:blank\",\"title\":\"Unauthorized\",\"status\":401}";

  @Bean
  SecurityFilterChain securityFilterChain(HttpSecurity http, AuthenticationEntryPoint entryPoint)
      throws Exception {
    http.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .csrf(AbstractHttpConfigurer::disable)
        .formLogin(AbstractHttpConfigurer::disable)
        .httpBasic(AbstractHttpConfigurer::disable)
        .logout(AbstractHttpConfigurer::disable)
        .requestCache(AbstractHttpConfigurer::disable)
        .authorizeHttpRequests(
            auth ->
                auth.requestMatchers("/actuator/health", "/api/v1/oidc/**")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .oauth2ResourceServer(
            oauth -> oauth.jwt(Customizer.withDefaults()).authenticationEntryPoint(entryPoint))
        .exceptionHandling(e -> e.authenticationEntryPoint(entryPoint));
    return http.build();
  }

  /**
   * Remote-JWKS decoder: keys are discovered from the issuer on the first token, not at startup.
   */
  @Bean
  JwtDecoder jwtDecoder(PlatformProperties properties) {
    return new LazyJwtDecoder(
        () -> {
          NimbusJwtDecoder decoder =
              NimbusJwtDecoder.withIssuerLocation(properties.issuerUri()).build();
          decoder.setJwtValidator(PlatformJwtValidators.create(properties));
          return decoder;
        });
  }

  /** 401 as RFC 9457 problem+json with {@code WWW-Authenticate: Bearer}; no token, no internals. */
  @Bean
  AuthenticationEntryPoint problemEntryPoint(TokenRejectedListener listener) {
    return (request, response, exception) -> {
      listener.onRejected(exception);
      response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
      response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
      response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
      response.setCharacterEncoding(StandardCharsets.UTF_8.name());
      response.getWriter().write(PROBLEM_BODY);
    };
  }
}
