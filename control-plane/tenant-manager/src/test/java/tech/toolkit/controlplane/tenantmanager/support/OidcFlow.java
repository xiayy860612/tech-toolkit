package tech.toolkit.controlplane.tenantmanager.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.jayway.jsonpath.JsonPath;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.util.UriComponentsBuilder;

/** Drives the authorization-code + PKCE flow like platform-admin's BFF would, via MockMvc. */
public final class OidcFlow {

  public static final String CLIENT_ID = "platform-admin";
  public static final String CLIENT_SECRET = "test-client-secret-value";
  public static final String REDIRECT_URI = "http://localhost:3000/auth/callback";
  public static final String POST_LOGOUT_URI = "http://localhost:3000/";

  public record Tokens(String accessToken, String refreshToken, String idToken) {}

  private final MockMvc mvc;
  private final MockHttpSession session = new MockHttpSession();
  private final String verifier;
  private final String challenge;
  private final String state;

  public OidcFlow(MockMvc mvc) {
    this.mvc = mvc;
    byte[] random = new byte[32];
    new SecureRandom().nextBytes(random);
    this.verifier = Base64.getUrlEncoder().withoutPadding().encodeToString(random);
    this.challenge = sha256(verifier);
    this.state = "state-" + verifier.substring(0, 8);
  }

  public MockHttpSession session() {
    return session;
  }

  public String state() {
    return state;
  }

  public String verifier() {
    return verifier;
  }

  public MvcResult authorize() throws Exception {
    return authorizeWith(REDIRECT_URI, true);
  }

  public MvcResult authorizeWith(String redirectUri, boolean pkce) throws Exception {
    MultiValueMap<String, String> params = new LinkedMultiValueMap<>();
    params.add("response_type", "code");
    params.add("client_id", CLIENT_ID);
    params.add("redirect_uri", redirectUri);
    params.add("scope", "openid");
    params.add("state", state);
    if (pkce) {
      params.add("code_challenge", challenge);
      params.add("code_challenge_method", "S256");
    }
    return mvc.perform(
            get("/oauth2/authorize")
                .queryParams(params)
                .accept(MediaType.TEXT_HTML)
                .session(session))
        .andReturn();
  }

  public MvcResult submitLogin(String login, String password) throws Exception {
    return mvc.perform(
            post("/login")
                .with(csrf())
                .param("username", login)
                .param("password", password)
                .session(session))
        .andReturn();
  }

  /** authorize → login page → submit credentials → follow the saved request → code. */
  public String loginAndGetCode(String login, String password) throws Exception {
    MvcResult toLogin = authorize();
    assertThat(toLogin.getResponse().getRedirectedUrl()).endsWith("/login");

    MvcResult loggedIn = submitLogin(login, password);
    String back = loggedIn.getResponse().getRedirectedUrl();
    assertThat(back).as("redirect after login").contains("/oauth2/authorize");

    MvcResult authorized =
        mvc.perform(get(URI.create(back)).accept(MediaType.TEXT_HTML).session(session)).andReturn();
    String location = authorized.getResponse().getRedirectedUrl();
    assertThat(location).startsWith(REDIRECT_URI);
    UriComponentsBuilder uri = UriComponentsBuilder.fromUriString(location);
    assertThat(uri.build().getQueryParams().getFirst("state")).isEqualTo(state);
    return uri.build().getQueryParams().getFirst("code");
  }

  public MvcResult exchange(String code) throws Exception {
    return exchange(code, verifier);
  }

  public MvcResult exchange(String code, String codeVerifier) throws Exception {
    return mvc.perform(
            post("/oauth2/token")
                .with(httpBasic(CLIENT_ID, CLIENT_SECRET))
                .param("grant_type", "authorization_code")
                .param("code", code)
                .param("redirect_uri", REDIRECT_URI)
                .param("code_verifier", codeVerifier))
        .andReturn();
  }

  public MvcResult refresh(String refreshToken) throws Exception {
    return mvc.perform(
            post("/oauth2/token")
                .with(httpBasic(CLIENT_ID, CLIENT_SECRET))
                .param("grant_type", "refresh_token")
                .param("refresh_token", refreshToken))
        .andReturn();
  }

  public MvcResult revoke(String token) throws Exception {
    return mvc.perform(
            post("/oauth2/revoke").with(httpBasic(CLIENT_ID, CLIENT_SECRET)).param("token", token))
        .andReturn();
  }

  public Tokens login(String login, String password) throws Exception {
    MvcResult result = exchange(loginAndGetCode(login, password));
    assertThat(result.getResponse().getStatus()).as("token response").isEqualTo(200);
    return parse(result);
  }

  public static Tokens parse(MvcResult tokenResponse) throws Exception {
    String body = tokenResponse.getResponse().getContentAsString(StandardCharsets.UTF_8);
    return new Tokens(
        JsonPath.read(body, "$.access_token"),
        JsonPath.read(body, "$.refresh_token"),
        JsonPath.read(body, "$.id_token"));
  }

  private static String sha256(String value) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII));
      return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
