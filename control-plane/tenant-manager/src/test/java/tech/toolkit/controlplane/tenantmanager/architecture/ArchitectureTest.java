package tech.toolkit.controlplane.tenantmanager.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noFields;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.library.GeneralCodingRules;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RestController;

/** The package layering is a design decision; these rules keep it from eroding. */
@AnalyzeClasses(
    packages = ArchitectureTest.BASE,
    importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

  static final String BASE = "tech.toolkit.controlplane.tenantmanager";

  private static String pkg(String name) {
    return BASE + "." + name + "..";
  }

  @ArchTest
  static final ArchRule packagesAreFreeOfCycles =
      slices().matching(BASE + ".(*)..").should().beFreeOfCycles();

  /** identity is the foundation: it knows nothing about who uses it. */
  @ArchTest
  static final ArchRule identityDependsOnNothingAbove =
      noClasses()
          .that()
          .resideInAPackage(pkg("identity"))
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              pkg("role"),
              pkg("tenant"),
              pkg("membership"),
              pkg("api"),
              pkg("authserver"),
              pkg("config"),
              pkg("audit"));

  /** The authorization server only sees roles through the UserClaimsSource port. */
  @ArchTest
  static final ArchRule authserverDoesNotKnowRolesTenantsOrTheApi =
      noClasses()
          .that()
          .resideInAPackage(pkg("authserver"))
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              pkg("role"), pkg("tenant"), pkg("membership"), pkg("api"), pkg("config"));

  @ArchTest
  static final ArchRule tenantIsSelfContained =
      noClasses()
          .that()
          .resideInAPackage(pkg("tenant"))
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              pkg("identity"),
              pkg("role"),
              pkg("membership"),
              pkg("api"),
              pkg("authserver"),
              pkg("config"));

  @ArchTest
  static final ArchRule roleAndMembershipDoNotReachIntoTheApiOrEachOther =
      noClasses()
          .that()
          .resideInAnyPackage(pkg("role"), pkg("membership"))
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(pkg("api"), pkg("config"));

  @ArchTest
  static final ArchRule membershipDoesNotUseRoles =
      noClasses()
          .that()
          .resideInAPackage(pkg("membership"))
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(pkg("role"), pkg("authserver"));

  @ArchTest
  static final ArchRule restControllersLiveInTheApiPackage =
      classes()
          .that()
          .areAnnotatedWith(RestController.class)
          .should()
          .resideInAPackage(pkg("api"))
          .allowEmptyShould(true);

  /** The only server-rendered page is the login form. */
  @ArchTest
  static final ArchRule mvcControllersAreOnlyTheLoginPage =
      classes()
          .that()
          .areAnnotatedWith(Controller.class)
          .and()
          .areNotAnnotatedWith(RestController.class)
          .should()
          .haveSimpleName("LoginController")
          .allowEmptyShould(true);

  @ArchTest
  static final ArchRule noStandardStreams =
      GeneralCodingRules.NO_CLASSES_SHOULD_ACCESS_STANDARD_STREAMS.allowEmptyShould(true);

  @ArchTest
  static final ArchRule noFieldInjection =
      noFields().should().beAnnotatedWith(Autowired.class).allowEmptyShould(true);
}
