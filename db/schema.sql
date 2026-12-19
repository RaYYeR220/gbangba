-- Gbangba database schema (Postgres). The app connects as a dedicated role with
-- search_path = gb; only that role can read or write these tables.
create schema if not exists gb;

create table gb.circles (
  id text primary key,
  name text not null,
  demo boolean not null default false,
  head_seq int not null default 0,
  head_hash text not null default repeat('0', 64),
  invite_hash text,
  created_at timestamptz not null default now()
);

-- one row per ledger entry; body is the exact canonical JSON that was hashed
create table gb.events (
  circle_id text not null references gb.circles(id) on delete cascade,
  seq int not null,
  type text not null,
  body text not null,
  hash text not null,
  inserted_at timestamptz not null default now(),
  primary key (circle_id, seq)
);

-- honest copies kept only for a demo group's "rewrite history" button
create table gb.demo_originals (
  circle_id text not null references gb.circles(id) on delete cascade,
  seq int not null,
  body text not null,
  hash text not null,
  primary key (circle_id, seq)
);

create table gb.circles_meta (
  id text primary key references gb.circles(id) on delete cascade,
  cast_json text not null,
  seeded_at timestamptz not null default now()
);

-- personal links: only a hash of each token is stored
create table gb.tokens (
  token_hash text primary key,
  circle_id text not null references gb.circles(id) on delete cascade,
  subject text not null,
  role text not null check (role in ('member', 'organiser', 'guarantor')),
  created_at timestamptz not null default now()
);
create index tokens_circle on gb.tokens (circle_id);

-- receipt checks computed by the server; a payment references one by id
create table gb.receipt_checks (
  id text primary key,
  circle_id text not null references gb.circles(id) on delete cascade,
  payer_id text not null,
  round int not null,
  summary text not null,
  created_at timestamptz not null default now()
);
create index receipt_checks_circle on gb.receipt_checks (circle_id, created_at desc);

-- hourly caps on model calls, per salted visitor hash
create table gb.ai_usage (
  id bigserial primary key,
  bucket text not null,
  kind text not null,
  at timestamptz not null default now()
);
create index ai_usage_bucket_at on gb.ai_usage (bucket, at desc);

-- the ledger is append-only: no edits or deletes, except in demo groups or when a whole circle is deleted
create or replace function gb.events_append_only() returns trigger
language plpgsql as $$
declare c_demo boolean;
begin
  select demo into c_demo from gb.circles where id = old.circle_id;
  if c_demo is null or c_demo then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  raise exception 'ledger events are append-only (circle %, event %)', old.circle_id, old.seq;
end $$;

create trigger events_no_update before update on gb.events for each row execute function gb.events_append_only();
create trigger events_no_delete before delete on gb.events for each row execute function gb.events_append_only();
