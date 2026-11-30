package tech.toolkit.platform.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(
    properties = {
      "platform.oidc.issuer-uri=https://oidc.test/realms/master",
      "platform.oidc.authorized-party=s2u2m-platform"
    })
class MeControllerTest {

  @Autowired MockMvc mvc;

  private ResultActions me(Map<String, Object> claims) throws Exception {
    return mvc.perform(get("/api/v1/me").with(jwt().jwt(b -> claims.forEach(b::claim))));
  }

  private static Jwt jwtOf(Map<String, Object> claims) {
    return new Jwt(
        "t", Instant.now(), Instant.now().plusSeconds(60), Map.of("alg", "none"), claims);
  }

  @Test
  void returnsContractFieldsUsingFullName() throws Exception {
    me(Map.of(
            "sub", "u-1",
            "preferred_username", "alice",
            "name", "Alice Liddell",
            "email", "alice@example.com"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.sub").value("u-1"))
        .andExpect(jsonPath("$.username").value("alice"))
        .andExpect(jsonPath("$.displayName").value("Alice Liddell"))
        .andExpect(jsonPath("$.email").value("alice@example.com"))
        .andExpect(jsonPath("$.initial").value("A"))
        .andExpect(jsonPath("$.name").doesNotExist());
  }

  @Test
  void fallsBackToUsernameWhenNameMissing() throws Exception {
    me(Map.of("sub", "u-1", "preferred_username", "bob"))
        .andExpect(jsonPath("$.displayName").value("bob"))
        .andExpect(jsonPath("$.initial").value("b"))
        .andExpect(jsonPath("$.email").value((Object) null));
  }

  @Test
  void fallsBackToUsernameWhenNameBlank() throws Exception {
    me(Map.of("sub", "u-1", "preferred_username", "bob", "name", "   "))
        .andExpect(jsonPath("$.displayName").value("bob"));
  }

  @Test
  void neverReturnsEmptyDisplayNameEvenWithoutUsername() throws Exception {
    me(Map.of("sub", "u-1"))
        .andExpect(jsonPath("$.username").value("u-1"))
        .andExpect(jsonPath("$.displayName").value("u-1"))
        .andExpect(jsonPath("$.initial").value("u"));
  }

  @Test
  void initialIsTakenByCodePointNotChar() {
    MeResponse chinese = MeResponse.from(jwtOf(Map.of("sub", "u", "name", "张三")));
    assertThat(chinese.initial()).isEqualTo("张");

    // U+20BB7 is outside the BMP: two UTF-16 chars, one code point
    MeResponse supplementary = MeResponse.from(jwtOf(Map.of("sub", "u", "name", "𠮷野家")));
    assertThat(supplementary.initial()).isEqualTo("𠮷").hasSize(2);

    MeResponse emoji = MeResponse.from(jwtOf(Map.of("sub", "u", "name", "😀 Smile")));
    assertThat(emoji.initial()).isEqualTo("😀");
  }

  @Test
  void initialLengthIsBetweenOneAndFour() {
    for (String name : new String[] {"a", "Zed", "😀", "李", " leading space"}) {
      MeResponse r = MeResponse.from(jwtOf(Map.of("sub", "u", "name", name)));
      assertThat(r.initial()).isNotEmpty().hasSizeLessThanOrEqualTo(4);
      assertThat(r.displayName()).isNotBlank();
    }
  }

  @Test
  void blankEmailBecomesNull() {
    MeResponse r =
        MeResponse.from(jwtOf(Map.of("sub", "u", "preferred_username", "a", "email", " ")));
    assertThat(r.email()).isNull();
  }
}
