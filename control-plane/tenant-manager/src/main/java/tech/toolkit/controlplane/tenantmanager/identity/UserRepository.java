package tech.toolkit.controlplane.tenantmanager.identity;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface UserRepository extends JpaRepository<User, UUID>, JpaSpecificationExecutor<User> {

  Optional<User> findByUsernameKey(String usernameKey);

  Optional<User> findByEmailKey(String emailKey);
}
