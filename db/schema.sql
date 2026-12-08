-- widget-share schema. Safe to run more than once.

create table if not exists users (
  id                serial primary key,
  name              text not null check (char_length(name) between 1 and 40),
  token_hash        text not null unique,
  avatar            bytea,
  avatar_updated_at timestamptz,
  created_at        timestamptz not null default now()
);

-- A group of friends who share missions. For now: one pair.
create table if not exists friend_groups (
  id         serial primary key,
  name       text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id integer not null references friend_groups(id) on delete cascade,
  user_id  integer not null references users(id) on delete cascade,
  primary key (group_id, user_id)
);

create table if not exists missions (
  id          serial primary key,
  group_id    integer not null references friend_groups(id) on delete cascade,
  sender_id   integer not null references users(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 30),
  description text not null check (char_length(description) between 1 and 120),
  scheme      text not null check (scheme in ('pink', 'blue')),
  created_at  timestamptz not null default now()
);

create index if not exists missions_group_latest
  on missions (group_id, created_at desc, id desc);
