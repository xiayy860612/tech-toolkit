package tech.toolkit.controlplane.tenantmanager.role;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tech.toolkit.controlplane.tenantmanager.api.UserAdminService;
import tech.toolkit.controlplane.tenantmanager.common.ConflictException;
import tech.toolkit.controlplane.tenantmanager.identity.User;
import tech.toolkit.controlplane.tenantmanager.identity.UserStatus;
import tech.toolkit.controlplane.tenantmanager.support.IntegrationTestBase;

/** Not transactional on purpose: each call runs in its own transaction on its own thread. */
class LastAdminConcurrencyTest extends IntegrationTestBase {

  @Autowired RoleService roles;
  @Autowired UserAdminService admin;

  @Test
  void twoAdminsRemovingEachOtherNeverLeaveZero() throws Exception {
    clearAdmins();
    User a = newUser("race-a");
    User b = newUser("race-b");
    roles.setRoles(a.getId(), Set.of(PlatformRole.PLATFORM_ADMIN));
    roles.setRoles(b.getId(), Set.of(PlatformRole.PLATFORM_ADMIN));

    int succeeded =
        race(
            () -> {
              roles.setRoles(a.getId(), Set.of());
              return true;
            },
            () -> {
              roles.setRoles(b.getId(), Set.of());
              return true;
            });

    assertThat(succeeded).isEqualTo(1);
    assertThat(adminCount()).isEqualTo(1);
  }

  @Test
  void disablingOneAdminWhileDemotingTheOtherIsAlsoSafe() throws Exception {
    clearAdmins();
    User a = newUser("mix-a");
    User b = newUser("mix-b");
    roles.setRoles(a.getId(), Set.of(PlatformRole.PLATFORM_ADMIN));
    roles.setRoles(b.getId(), Set.of(PlatformRole.PLATFORM_ADMIN));

    int succeeded =
        race(
            () -> {
              admin.setStatus(a.getId(), UserStatus.DISABLED);
              return true;
            },
            () -> {
              admin.setPlatformRoles(b.getId(), Set.of());
              return true;
            });

    assertThat(succeeded).isEqualTo(1);
    Integer activeAdmins =
        jdbc.queryForObject(
            "select count(*) from platform_user_role r join users u on u.id = r.user_id"
                + " where r.role = 'PLATFORM_ADMIN' and u.status = 'ACTIVE'",
            Integer.class);
    assertThat(activeAdmins).isEqualTo(1);
  }

  private int adminCount() {
    return jdbc.queryForObject(
        "select count(*) from platform_user_role where role = 'PLATFORM_ADMIN'", Integer.class);
  }

  /** Runs both actions at the same instant; returns how many succeeded (the rest must be 409). */
  private static int race(Callable<Boolean> first, Callable<Boolean> second) throws Exception {
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      CountDownLatch go = new CountDownLatch(1);
      List<Future<Boolean>> results =
          List.of(
              pool.submit(
                  () -> {
                    go.await();
                    return first.call();
                  }),
              pool.submit(
                  () -> {
                    go.await();
                    return second.call();
                  }));
      go.countDown();
      int ok = 0;
      for (Future<Boolean> result : results) {
        try {
          if (result.get()) {
            ok++;
          }
        } catch (ExecutionException e) {
          assertThat(e.getCause()).isInstanceOf(ConflictException.class);
        }
      }
      return ok;
    } finally {
      pool.shutdownNow();
    }
  }
}
