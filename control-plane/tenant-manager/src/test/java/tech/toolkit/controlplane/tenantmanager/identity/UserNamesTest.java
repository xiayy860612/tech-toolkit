package tech.toolkit.controlplane.tenantmanager.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import tech.toolkit.controlplane.tenantmanager.common.InvalidRequestException;

class UserNamesTest {

  @Test
  void keyIsTrimmedAndLowercased() {
    assertThat(UserNames.key("  Alice.B ")).isEqualTo("alice.b");
    assertThat(UserNames.key("A@Example.COM")).isEqualTo("a@example.com");
  }

  @Test
  void acceptsValidUsername() {
    assertThat(UserNames.requireValidUsername("Alice_01.x-y")).isEqualTo("Alice_01.x-y");
  }

  @Test
  void rejectsInvalidUsernames() {
    for (String bad :
        new String[] {null, "", "ab", "a@b.com", "has space", "x".repeat(65), "名字名字"}) {
      assertThatThrownBy(() -> UserNames.requireValidUsername(bad))
          .as("username %s", bad)
          .isInstanceOf(InvalidRequestException.class);
    }
  }

  @Test
  void acceptsValidEmailAndKeepsOriginalCase() {
    assertThat(UserNames.requireValidEmail(" Alice@Example.com ")).isEqualTo("Alice@Example.com");
  }

  @Test
  void rejectsInvalidEmails() {
    for (String bad :
        new String[] {
          null, "", "alice", "@x.com", "a@", "a b@x.com", "a@x", "a".repeat(250) + "@x.com"
        }) {
      assertThatThrownBy(() -> UserNames.requireValidEmail(bad))
          .as("email %s", bad)
          .isInstanceOf(InvalidRequestException.class);
    }
  }

  @Test
  void rejectsBlankOrTooLongDisplayName() {
    assertThat(UserNames.requireValidDisplayName(" Alice ")).isEqualTo("Alice");
    assertThatThrownBy(() -> UserNames.requireValidDisplayName(" "))
        .isInstanceOf(InvalidRequestException.class);
    assertThatThrownBy(() -> UserNames.requireValidDisplayName("x".repeat(101)))
        .isInstanceOf(InvalidRequestException.class);
    assertThatThrownBy(() -> UserNames.requireValidDisplayName(null))
        .isInstanceOf(InvalidRequestException.class);
  }
}
