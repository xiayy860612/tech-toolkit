package tech.toolkit.platform.session;

import java.util.Optional;
import java.util.function.Predicate;

/** Narrow storage seam: in-memory today; Redis or a database can replace it later. */
public interface SessionStore {

  /** Inserts or replaces. */
  void save(Session session);

  /** Replaces only if the session still exists (so a concurrent logout is not undone). */
  boolean update(Session session);

  Optional<Session> find(String id);

  void delete(String id);

  void removeIf(Predicate<Session> predicate);
}
