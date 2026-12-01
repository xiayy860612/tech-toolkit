package tech.toolkit.platform.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import tech.toolkit.platform.audit.TokenRejectedListener;
import tech.toolkit.platform.audit.TokenRejectionReason;
import tech.toolkit.platform.session.Problems;
import tech.toolkit.platform.session.SessionAuthenticationFilter;
import tech.toolkit.platform.session.SessionService;

/**
 * Session-authenticated API: callers send {@code Authorization: Session <id>} (see {@link
 * SessionAuthenticationFilter}). There is no login page, cookie or CSRF token (browsers never call
 * this service), so CSRF protection is disabled on purpose.
 */
@Configuration
@EnableConfigurationProperties(PlatformProperties.class)
public class SecurityConfig {

  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      AuthenticationEntryPoint entryPoint,
      SessionService sessions,
      JwtDecoder jwtDecoder,
      TokenRejectedListener listener)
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
        .addFilterBefore(
            new SessionAuthenticationFilter(sessions, jwtDecoder, listener),
            AuthorizationFilter.class)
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

  /**
   * 401 as RFC 9457 problem+json with {@code WWW-Authenticate: Session}; no token, no internals.
   */
  @Bean
  AuthenticationEntryPoint problemEntryPoint(TokenRejectedListener listener) {
    return (request, response, exception) -> {
      listener.onRejected(TokenRejectionReason.MISSING);
      Problems.write(response, HttpStatus.UNAUTHORIZED);
    };
  }
}
