-- Built-in platform roles held by a user. The role -> permission mapping lives in code.
create table platform_user_role (
    user_id uuid        not null references users (id) on delete cascade,
    role    varchar(32) not null,
    primary key (user_id, role),
    constraint ck_platform_user_role_role
        check (role in ('PLATFORM_ADMIN', 'PLATFORM_OPERATOR', 'PLATFORM_AUDITOR'))
);

create index idx_platform_user_role_role on platform_user_role (role);
