# Data Model: tenant-manager

```mermaid
erDiagram
  USERS ||--o{ PLATFORM_USER_ROLE : has
  USERS ||--o{ TENANT_MEMBERSHIPS : joins
  TENANTS ||--o{ TENANT_MEMBERSHIPS : has
  USERS {
    uuid id PK
    string username
    string username_key UK "小写规范化"
    string email
    string email_key UK "小写规范化"
    string display_name
    string password_hash
    string status "ACTIVE|DISABLED"
    int failed_attempts
    timestamp locked_until
    timestamp created_at
    timestamp updated_at
  }
  PLATFORM_USER_ROLE {
    uuid user_id PK,FK
    string role PK "PLATFORM_ADMIN|PLATFORM_OPERATOR|PLATFORM_AUDITOR"
  }
  TENANTS {
    uuid id PK
    string slug UK "创建后不可改"
    string name
    string status "ACTIVE|SUSPENDED"
    timestamp created_at
    timestamp updated_at
  }
  TENANT_MEMBERSHIPS {
    uuid tenant_id PK,FK
    uuid user_id PK,FK
    timestamp created_at
  }
```

SAS 官方表（Flyway 内置）：`oauth2_registered_client`、`oauth2_authorization`、`oauth2_authorization_consent`。

## 规则

| 规则 | 保证方式 |
|---|---|
| 用户名/邮箱全局唯一、不区分大小写 | `*_key` 列 + 唯一索引；服务层先查后写，冲突映射 409 |
| 至少保留 1 个 `PLATFORM_ADMIN` | 服务层在事务内计数；移除角色、停用用户时校验 |
| `(tenant_id, user_id)` 唯一 | 联合主键 |
| 只软停用 | 无物理删除接口；外键 `ON DELETE RESTRICT` |
| 状态流转 | 用户 ACTIVE⇄DISABLED；租户 ACTIVE⇄SUSPENDED |

## 权限映射（代码内枚举）

| Permission | ADMIN | OPERATOR | AUDITOR |
|---|:-:|:-:|:-:|
| `USER_READ` | ✅ | ✅ | ✅ |
| `USER_WRITE`、`ROLE_ASSIGN` | ✅ | ❌ | ❌ |
| `TENANT_READ` | ✅ | ✅ | ✅ |
| `TENANT_WRITE`、`MEMBER_WRITE` | ✅ | ✅ | ❌ |
