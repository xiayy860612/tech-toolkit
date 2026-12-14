create table tenants (
    id         uuid         not null primary key,
    slug       varchar(63)  not null,
    name       varchar(100) not null,
    status     varchar(16)  not null,
    created_at timestamptz  not null,
    updated_at timestamptz  not null,
    constraint uk_tenants_slug unique (slug),
    constraint ck_tenants_status check (status in ('ACTIVE', 'SUSPENDED'))
);

-- A user belongs to any number of tenants; membership carries no tenant-level role.
create table tenant_memberships (
    tenant_id  uuid        not null references tenants (id),
    user_id    uuid        not null references users (id),
    created_at timestamptz not null,
    primary key (tenant_id, user_id)
);

create index idx_tenant_memberships_user on tenant_memberships (user_id);
