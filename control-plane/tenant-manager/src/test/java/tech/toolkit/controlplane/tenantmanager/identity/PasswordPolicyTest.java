package tech.toolkit.controlplane.tenantmanager.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;

class PasswordPolicyTest {

  @Test
  void acceptsTwelveToSeventyTwoBytes() {
    assertThat(PasswordPolicy.requireValid("a".repeat(12))).isEqualTo("a".repeat(12));
    assertThat(PasswordPolicy.requireValid("a".repeat(72))).hasSize(72);
  }

  @Test
  void rejectsShortAndNull() {
    assertThatThrownBy(() -> PasswordPolicy.requireValid("a".repeat(11)))
        .isInstanceOf(InvalidRequestException.class);
    assertThatThrownBy(() -> PasswordPolicy.requireValid(null))
        .isInstanceOf(InvalidRequestException.class);
  }

  @Test
  void rejectsMoreThanSeventyTwoUtf8Bytes() {
    assertThatThrownBy(() -> PasswordPolicy.requireValid("a".repeat(73)))
        .isInstanceOf(InvalidRequestException.class);
    // 25 CJK characters = 75 bytes
    assertThatThrownBy(() -> PasswordPolicy.requireValid("密".repeat(25)))
        .isInstanceOf(InvalidRequestException.class);
  }

  @Test
  void errorMessageNeverEchoesThePassword() {
    assertThatThrownBy(() -> PasswordPolicy.requireValid("tiny-pw"))
        .hasMessageNotContaining("tiny-pw");
  }
}
