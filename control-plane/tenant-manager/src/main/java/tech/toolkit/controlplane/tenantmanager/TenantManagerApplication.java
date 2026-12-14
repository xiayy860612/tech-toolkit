package tech.toolkit.controlplane.tenantmanager;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class TenantManagerApplication {

  public static void main(String[] args) {
    SpringApplication.run(TenantManagerApplication.class, args);
  }
}
