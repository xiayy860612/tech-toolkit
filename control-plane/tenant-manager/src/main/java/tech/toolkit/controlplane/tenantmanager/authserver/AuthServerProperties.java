package tech.toolkit.controlplane.tenantmanager.authserver;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/** Startup fails when anything required is missing or blank. */
@Validated
@ConfigurationProperties("tenant-manager")
public record AuthServerProperties(
    @NotBlank String issuerUri,
    @Valid @NotNull Jwk jwk,
    @Valid @NotNull Client client,
    @Valid @DefaultValue Login login) {

  public record Jwk(@NotBlank String privatePem, @NotBlank String publicPem) {

    @Override
    public String toString() {
      return "Jwk[redacted]";
    }
  }

  public record Client(
      @NotBlank String id,
      @NotBlank String secret,
      @NotEmpty List<@NotBlank String> redirectUris,
      @NotEmpty List<@NotBlank String> postLogoutRedirectUris) {

    @Override
    public String toString() {
      return "Client[id=" + id + "]";
    }
  }

  public record Login(
      @Positive @DefaultValue("5") int maxFailures,
      @NotNull @DefaultValue("15m") Duration lockDuration) {}
}
