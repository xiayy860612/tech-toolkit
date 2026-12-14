package tech.toolkit.controlplane.tenantmanager.authserver;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import tech.toolkit.controlplane.tenantmanager.authserver.AuthServerProperties.Client;
import tech.toolkit.controlplane.tenantmanager.authserver.AuthServerProperties.Jwk;
import tech.toolkit.controlplane.tenantmanager.authserver.AuthServerProperties.Login;

class AuthServerPropertiesTest {

  private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

  private AuthServerProperties valid() {
    return new AuthServerProperties(
        "https://tm.example.com",
        new Jwk("private-pem", "public-pem"),
        new Client(
            "platform-admin",
            "s3cr3t-value",
            List.of("https://admin.example.com/auth/callback"),
            List.of("https://admin.example.com/")),
        new Login(5, Duration.ofMinutes(15)));
  }

  @Test
  void acceptsCompleteConfiguration() {
    assertThat(validator.validate(valid())).isEmpty();
  }

  @Test
  void rejectsMissingValues() {
    AuthServerProperties base = valid();
    assertThat(
            validator.validate(
                new AuthServerProperties("", base.jwk(), base.client(), base.login())))
        .isNotEmpty();
    assertThat(
            validator.validate(
                new AuthServerProperties(
                    base.issuerUri(), new Jwk("", "x"), base.client(), base.login())))
        .isNotEmpty();
    assertThat(
            validator.validate(
                new AuthServerProperties(
                    base.issuerUri(),
                    base.jwk(),
                    new Client(
                        "platform-admin", "", List.of("https://a/cb"), List.of("https://a/")),
                    base.login())))
        .isNotEmpty();
    assertThat(
            validator.validate(
                new AuthServerProperties(
                    base.issuerUri(),
                    base.jwk(),
                    new Client("platform-admin", "s", List.of(), List.of("https://a/")),
                    base.login())))
        .isNotEmpty();
    assertThat(
            validator.validate(
                new AuthServerProperties(
                    base.issuerUri(),
                    base.jwk(),
                    base.client(),
                    new Login(0, Duration.ofMinutes(1)))))
        .isNotEmpty();
  }

  @Test
  void toStringNeverLeaksSecretsOrKeys() {
    String text = valid().toString();

    assertThat(text)
        .doesNotContain("s3cr3t-value")
        .doesNotContain("private-pem")
        .doesNotContain("public-pem");
  }
}
