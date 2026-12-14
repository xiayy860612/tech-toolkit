package tech.toolkit.controlplane.tenantmanager.authserver;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.jwk.RSAKey;
import java.security.KeyPair;
import org.junit.jupiter.api.Test;
import tech.toolkit.controlplane.tenantmanager.support.TestKeys;

class PemKeysTest {

  @Test
  void parsesPemPairIntoStableKeyIdAndKeepsPrivatePart() {
    RSAKey first = PemKeys.rsaKey(TestKeys.privatePem(), TestKeys.publicPem());
    RSAKey second = PemKeys.rsaKey(TestKeys.privatePem(), TestKeys.publicPem());

    assertThat(first.isPrivate()).isTrue();
    assertThat(first.getKeyID()).isNotBlank().isEqualTo(second.getKeyID());
    assertThat(first.toPublicJWK().isPrivate()).isFalse();
  }

  @Test
  void acceptsLiteralBackslashNewlinesFromEnvironmentVariables() {
    String privateOneLine = TestKeys.privatePem().replace("\n", "\\n");
    String publicOneLine = TestKeys.publicPem().replace("\n", "\\n");

    assertThat(PemKeys.rsaKey(privateOneLine, publicOneLine).getKeyID())
        .isEqualTo(PemKeys.rsaKey(TestKeys.privatePem(), TestKeys.publicPem()).getKeyID());
  }

  @Test
  void rejectsMismatchedPair() {
    KeyPair other = TestKeys.generate(2048);

    assertThatThrownBy(() -> PemKeys.rsaKey(TestKeys.privatePem(), TestKeys.publicPem(other)))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void rejectsGarbageWrongLabelAndWeakKeys() {
    assertThatThrownBy(() -> PemKeys.rsaKey("not a pem", TestKeys.publicPem()))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> PemKeys.rsaKey(TestKeys.publicPem(), TestKeys.publicPem()))
        .isInstanceOf(IllegalArgumentException.class);
    KeyPair weak = TestKeys.generate(1024);
    assertThatThrownBy(() -> PemKeys.rsaKey(TestKeys.privatePem(weak), TestKeys.publicPem(weak)))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void errorMessagesNeverContainKeyMaterial() {
    String privatePem = TestKeys.privatePem();
    String body = privatePem.lines().skip(1).findFirst().orElseThrow();

    assertThatThrownBy(() -> PemKeys.rsaKey(privatePem, "garbage")).hasMessageNotContaining(body);
  }
}
