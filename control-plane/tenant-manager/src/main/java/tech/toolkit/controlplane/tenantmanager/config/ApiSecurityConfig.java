package tech.toolkit.controlplane.tenantmanager.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;

/** The business API: stateless, bearer tokens only, errors as problem+json. */
@Configuration(proxyBeanMethods = false)
@EnableMethodSecurity
class ApiSecurityConfig {

  @Bean
  @Order(2)
  SecurityFilterChain apiChain(HttpSecurity http, PlatformAuthenticationConverter converter)
      throws Exception {
    AuthenticationEntryPoint unauthorized =
        (request, response, exception) -> {
          response.setHeader("WWW-Authenticate", "Bearer");
          ProblemResponses.write(response, HttpStatus.UNAUTHORIZED);
        };
    AccessDeniedHandler forbidden =
        (request, response, exception) -> ProblemResponses.write(response, HttpStatus.FORBIDDEN);

    http.securityMatcher("/api/**")
        .authorizeHttpRequests(authorize -> authorize.anyRequest().authenticated())
        // No cookies or sessions here: the bearer token is the only credential.
        .csrf(csrf -> csrf.disable())
        .sessionManagement(
            session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .oauth2ResourceServer(
            resourceServer ->
                resourceServer
                    .jwt(jwt -> jwt.jwtAuthenticationConverter(converter))
                    .authenticationEntryPoint(unauthorized)
                    .accessDeniedHandler(forbidden))
        .exceptionHandling(
            exceptions ->
                exceptions.authenticationEntryPoint(unauthorized).accessDeniedHandler(forbidden));
    return http.build();
  }
}
