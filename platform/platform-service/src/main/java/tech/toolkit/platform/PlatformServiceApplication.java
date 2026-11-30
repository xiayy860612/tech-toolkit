package tech.toolkit.platform;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class PlatformServiceApplication {

  public static void main(String[] args) {
    SpringApplication.run(PlatformServiceApplication.class, args);
  }
}
