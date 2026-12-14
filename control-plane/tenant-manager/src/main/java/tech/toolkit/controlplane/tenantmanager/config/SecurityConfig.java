package tech.toolkit.controlplane.tenantmanager.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.util.matcher.MediaTypeRequestMatcher;
import tech.toolkit.controlplane.tenantmanager.authserver.ActiveUserSessionFilter;
import tech.toolkit.controlplane.tenantmanager.identity.UserService;

@Configuration(proxyBeanMethods = false)
class SecurityConfig {

  /** OAuth2 / OIDC endpoints. Browser requests that need a user are sent to the login page. */
  @Bean
  @Order(1)
  SecurityFilterChain authorizationServerChain(HttpSecurity http, UserService users)
      throws Exception {
    http.oauth2AuthorizationServer(
        authorizationServer -> {
          http.securityMatcher(authorizationServer.getEndpointsMatcher());
          authorizationServer.oidc(Customizer.withDefaults());
        });
    http.addFilterAfter(new ActiveUserSessionFilter(users), SecurityContextHolderFilter.class);
    http.authorizeHttpRequests(authorize -> authorize.anyRequest().authenticated());
    http.exceptionHandling(
        exceptions ->
            exceptions.defaultAuthenticationEntryPointFor(
                new LoginUrlAuthenticationEntryPoint("/login"),
                new MediaTypeRequestMatcher(MediaType.TEXT_HTML)));
    return http.build();
  }

  /** Everything else: the login form and health; any other path requires a login. */
  @Bean
  @Order(3)
  SecurityFilterChain defaultChain(HttpSecurity http) throws Exception {
    http.authorizeHttpRequests(
            authorize ->
                authorize
                    .requestMatchers("/login", "/error", "/actuator/health")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .formLogin(form -> form.loginPage("/login"));
    return http.build();
  }
}
