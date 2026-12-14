package tech.toolkit.controlplane.tenantmanager.identity;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration(proxyBeanMethods = false)
class IdentityConfig {

  @Bean
  PasswordEncoder passwordEncoder(
      @Value("${tenant-manager.password.bcrypt-strength:10}") int strength) {
    return new BCryptPasswordEncoder(strength);
  }
}
