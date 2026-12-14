-- Sui Dev Pulse storage. Run once in the Supabase SQL editor.
-- Only the Netlify functions (service role key, server side) read or write.

create table if not exists check_results (
  id          bigserial primary key,
  run_at      timestamptz not null default now(),
  check_id    text        not null,
  status      text        not null check (status in ('up','degraded','down','unknown')),
  latency_ms  integer,
  detail      text,
  meta        jsonb
);
alter table check_results add column if not exists meta jsonb;
create index if not exists check_results_check_time on check_results (check_id, run_at desc);
create index if not exists check_results_time on check_results (run_at desc);

create table if not exists migration_runs (
  id         bigserial primary key,
  tested_at  timestamptz not null default now(),
  network    text not null,
  results    jsonb not null
);

alter table check_results  enable row level security;
alter table migration_runs enable row level security;
-- No policies on purpose: anon/public keys get nothing; the service role bypasses RLS.

-- Daily uptime per check for the last N days (up counts as up, degraded as half).
create or replace function daily_uptime(days integer default 90)
returns table (check_id text, day date, checks integer, up integer, degraded integer, down integer)
language sql stable as $$
  select check_id,
         (run_at at time zone 'UTC')::date as day,
         count(*)::int,
         count(*) filter (where status = 'up')::int,
         count(*) filter (where status = 'degraded')::int,
         count(*) filter (where status = 'down')::int
  from check_results
  where run_at > now() - make_interval(days => days)
  group by 1, 2
  order by 1, 2;
$$;

-- Keep 90 days.
create or replace function prune_old_results() returns void language sql as $$
  delete from check_results  where run_at    < now() - interval '90 days';
  delete from migration_runs where tested_at < now() - interval '90 days';
$$;
