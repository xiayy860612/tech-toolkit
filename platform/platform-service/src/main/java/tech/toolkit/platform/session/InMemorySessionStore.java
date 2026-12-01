package tech.toolkit.platform.session;

import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.function.Predicate;

/** Single-instance store: sessions are lost on restart (users log in again). */
public class InMemorySessionStore implements SessionStore {

  private final ConcurrentMap<String, Session> sessions = new ConcurrentHashMap<>();

  @Override
  public void save(Session session) {
    sessions.put(session.id(), session);
  }

  @Override
  public boolean update(Session session) {
    return sessions.computeIfPresent(session.id(), (k, old) -> session) != null;
  }

  @Override
  public Optional<Session> find(String id) {
    return id == null ? Optional.empty() : Optional.ofNullable(sessions.get(id));
  }

  @Override
  public void delete(String id) {
    if (id != null) sessions.remove(id);
  }

  @Override
  public void removeIf(Predicate<Session> predicate) {
    sessions.values().removeIf(predicate);
  }
}
