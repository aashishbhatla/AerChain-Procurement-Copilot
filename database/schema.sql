create table public.demo_workspaces (
  id uuid primary key,
  state jsonb not null default '{}'::jsonb check (octet_length(state::text) <= 524288),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.demo_workspaces enable row level security;
revoke all on public.demo_workspaces from public, anon, authenticated;
grant select, insert, update, delete on public.demo_workspaces to service_role;
create table public.demo_ai_budget (
  id integer primary key check (id=1),
  day_bucket date not null,
  minute_bucket timestamptz not null,
  day_count integer not null check(day_count>=0),
  minute_count integer not null check(minute_count>=0),
  lifetime_count integer not null check(lifetime_count>=0)
);
alter table public.demo_ai_budget enable row level security;
revoke all on public.demo_ai_budget from public, anon, authenticated;
grant select, insert, update on public.demo_ai_budget to service_role;
insert into public.demo_ai_budget values (1, (now() at time zone 'UTC')::date, date_trunc('minute',now()),0,0,0);
create function public.reserve_demo_ai_request() returns boolean
language plpgsql security invoker set search_path = '' as $$
declare b public.demo_ai_budget%rowtype; d date := (now() at time zone 'UTC')::date; m timestamptz := date_trunc('minute',now());
begin
 select * into b from public.demo_ai_budget where id=1 for update;
 if b.day_bucket <> d then b.day_count:=0; end if;
 if b.minute_bucket <> m then b.minute_count:=0; end if;
 if b.day_count >= 20 or b.minute_count >= 3 or b.lifetime_count >= 500 then return false; end if;
 update public.demo_ai_budget set day_bucket=d, minute_bucket=m, day_count=b.day_count+1, minute_count=b.minute_count+1, lifetime_count=b.lifetime_count+1 where id=1;
 return true;
end $$;
revoke all on function public.reserve_demo_ai_request() from public, anon, authenticated;
grant execute on function public.reserve_demo_ai_request() to service_role;
