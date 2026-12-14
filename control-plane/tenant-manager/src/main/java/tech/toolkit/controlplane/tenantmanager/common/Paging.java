package tech.toolkit.controlplane.tenantmanager.common;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

/** One place for the API's pagination rules: page ≥ 0 and 1 ≤ size ≤ 100. */
public final class Paging {

  public static final int MAX_SIZE = 100;

  private Paging() {}

  public static PageRequest of(int page, int size, Sort sort) {
    if (page < 0 || size < 1 || size > MAX_SIZE) {
      throw new InvalidRequestException("分页参数不合法：page ≥ 0，1 ≤ size ≤ " + MAX_SIZE);
    }
    return PageRequest.of(page, size, sort);
  }
}
