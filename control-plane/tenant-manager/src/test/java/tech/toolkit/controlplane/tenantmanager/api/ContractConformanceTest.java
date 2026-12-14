package tech.toolkit.controlplane.tenantmanager.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.Reader;
import java.lang.reflect.RecordComponent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.yaml.snakeyaml.Yaml;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.role.Permission;
import tech.toolkit.controlplane.tenantmanager.role.PlatformRole;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;
import tech.toolkit.controlplane.tenantmanager.tenant.TenantStatus;

/**
 * specs/004-tenant-manager/contracts/tenant-manager-api.yaml is the contract; the code must match
 * it in both directions: every documented operation exists, nothing undocumented is served, and the
 * wire shapes carry exactly the documented fields.
 */
class ContractConformanceTest extends IntegrationTestBase {

  private static final Path CONTRACT =
      Path.of("../../specs/004-tenant-manager/contracts/tenant-manager-api.yaml");
  private static final List<String> HTTP_METHODS = List.of("get", "post", "put", "patch", "delete");

  private static Map<String, Object> contract;

  @Autowired
  @Qualifier("requestMappingHandlerMapping")
  RequestMappingHandlerMapping mapping;

  @BeforeAll
  static void loadContract() throws IOException {
    try (Reader reader = Files.newBufferedReader(CONTRACT)) {
      contract = new Yaml().load(reader);
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> map(Object value) {
    return (Map<String, Object>) value;
  }

  private static String normalise(String path) {
    return path.replaceAll("\\{[^}]+}", "{}");
  }

  @Test
  void documentedOperationsAndServedOperationsAreTheSameSet() {
    Set<String> documented = new TreeSet<>();
    map(contract.get("paths"))
        .forEach(
            (path, item) ->
                map(item).keySet().stream()
                    .filter(HTTP_METHODS::contains)
                    .forEach(
                        method ->
                            documented.add(method.toUpperCase() + " /api/v1" + normalise(path))));

    Set<String> served = new TreeSet<>();
    for (RequestMappingInfo info : mapping.getHandlerMethods().keySet()) {
      Set<String> paths = info.getPathPatternsCondition().getPatternValues();
      for (String path : paths) {
        if (path.startsWith("/api/v1")) {
          info.getMethodsCondition()
              .getMethods()
              .forEach(method -> served.add(method.name() + " " + normalise(path)));
        }
      }
    }

    assertThat(served).isEqualTo(documented);
  }

  @Test
  void wireShapesCarryExactlyTheDocumentedFields() {
    Map<String, Class<?>> shapes =
        Map.ofEntries(
            Map.entry("Me", UserDtos.MeView.class),
            Map.entry("User", UserDtos.UserView.class),
            Map.entry("UserPage", UserDtos.UserPage.class),
            Map.entry("CreateUser", UserDtos.CreateUserRequest.class),
            Map.entry("UpdateUser", UserDtos.UpdateUserRequest.class),
            Map.entry("StatusChange", UserDtos.StatusRequest.class),
            Map.entry("ResetPassword", UserDtos.PasswordRequest.class),
            Map.entry("PlatformRoles", UserDtos.RolesRequest.class),
            Map.entry("Tenant", TenantDtos.TenantView.class),
            Map.entry("TenantPage", TenantDtos.TenantPage.class),
            Map.entry("CreateTenant", TenantDtos.CreateTenantRequest.class),
            Map.entry("UpdateTenant", TenantDtos.UpdateTenantRequest.class),
            Map.entry("TenantStatusChange", TenantDtos.TenantStatusRequest.class),
            Map.entry("AddMember", TenantDtos.AddMemberRequest.class),
            Map.entry("Member", TenantDtos.MemberView.class),
            Map.entry("MemberPage", TenantDtos.MemberPage.class));
    Map<String, Object> schemas = map(map(contract.get("components")).get("schemas"));

    shapes.forEach(
        (name, type) -> {
          Map<String, Object> schema = map(schemas.get(name));
          Set<String> properties = map(schema.get("properties")).keySet();
          Set<String> components =
              Arrays.stream(type.getRecordComponents())
                  .map(RecordComponent::getName)
                  .collect(Collectors.toSet());
          @SuppressWarnings("unchecked")
          List<String> required = (List<String>) schema.getOrDefault("required", List.of());

          assertThat(components).as("%s: undocumented fields", name).isSubsetOf(properties);
          assertThat(components).as("%s: missing required fields", name).containsAll(required);
        });
  }

  @Test
  void enumsMatchTheDocumentedValues() {
    Map<String, Object> schemas = map(map(contract.get("components")).get("schemas"));
    Map<String, Class<? extends Enum<?>>> enums =
        Map.of(
            "UserStatus", UserStatus.class,
            "TenantStatus", TenantStatus.class,
            "PlatformRole", PlatformRole.class,
            "Permission", Permission.class);

    enums.forEach(
        (name, type) -> {
          @SuppressWarnings("unchecked")
          List<String> documented = (List<String>) map(schemas.get(name)).get("enum");
          Set<String> actual =
              Arrays.stream(type.getEnumConstants()).map(Enum::name).collect(Collectors.toSet());
          assertThat(new HashSet<>(documented)).as(name).isEqualTo(actual);
        });
  }

  @Test
  void passwordLimitsInTheContractMatchThePolicy() {
    Map<String, Object> schemas = map(map(contract.get("components")).get("schemas"));
    for (String schema : List.of("CreateUser", "ResetPassword")) {
      Map<String, Object> password =
          map(map(map(schemas.get(schema)).get("properties")).get("password"));
      assertThat(password.get("minLength")).as(schema).isEqualTo(12);
      assertThat(password.get("maxLength")).as(schema).isEqualTo(72);
    }
  }
}
