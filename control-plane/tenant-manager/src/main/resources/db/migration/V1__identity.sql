create table users (
    id              uuid         primary key,
    username        varchar(64)  not null,
    username_key    varchar(64)  not null,
    email           varchar(254) not null,
    email_key       varchar(254) not null,
    display_name    varchar(100) not null,
    password_hash   varchar(100) not null,
    status          varchar(16)  not null,
    failed_attempts integer      not null default 0,
    locked_until    timestamptz,
    created_at      timestamptz  not null,
    updated_at      timestamptz  not null,
    constraint uk_users_username_key unique (username_key),
    constraint uk_users_email_key unique (email_key),
    constraint ck_users_status check (status in ('ACTIVE', 'DISABLED'))
);
