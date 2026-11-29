-- SHECARD v2 - schema Postgres. Também é aplicado automaticamente pela API (api/_lib/schema.js).

create table if not exists layouts (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  company     text not null default '',
  is_default  boolean not null default false,
  config      jsonb not null,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create table if not exists layout_versions (
  id          bigserial primary key,
  layout_id   uuid not null references layouts(id) on delete cascade,
  version     integer not null,
  name        text not null,
  config      jsonb not null,
  author      text not null default '',
  note        text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists layout_versions_layout_idx on layout_versions (layout_id, version desc);

create table if not exists badges (
  id              uuid primary key default gen_random_uuid(),
  file_name       text not null,
  name            text not null,
  company         text not null default '',
  data            jsonb not null default '{}'::jsonb,
  photo_url       text not null default '',
  url             text not null default '',
  layout_id       uuid references layouts(id) on delete set null,
  layout_name     text not null default '',
  layout_snapshot jsonb,
  version         integer not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create unique index if not exists badges_file_name_uq on badges (lower(file_name)) where deleted_at is null;
create index if not exists badges_created_idx on badges (created_at desc);

create table if not exists badge_versions (
  id          bigserial primary key,
  badge_id    uuid not null references badges(id) on delete cascade,
  version     integer not null,
  action      text not null,
  snapshot    jsonb not null,
  author      text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists badge_versions_badge_idx on badge_versions (badge_id, id desc);

create table if not exists settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
