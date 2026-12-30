-- Optional: run ONLY if the whole application is eligible for Gemini use
-- and the institution approves the opt-in adult public chat.
begin;
create table if not exists public.hc_ai_daily_quota (
  day date not null,
  user_id uuid not null,
  used integer not null check (used >= 0),
  primary key(day,user_id)
);
alter table public.hc_ai_daily_quota enable row level security;
revoke all on public.hc_ai_daily_quota from public, anon, authenticated;
create table if not exists public.hc_ai_minute_quota (
  bucket timestamptz primary key,
  used integer not null check (used >= 0)
);
alter table public.hc_ai_minute_quota enable row level security;
revoke all on public.hc_ai_minute_quota from public, anon, authenticated;
create or replace function public.hc_ai_reserve_quota(p_user_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  d date := (now() at time zone 'Asia/Kolkata')::date;
  user_used integer;
  total_used bigint;
  minute_used integer;
  m timestamptz := date_trunc('minute',now());
begin
  if p_user_id is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(624019);
  delete from public.hc_ai_daily_quota where day < d - 7;
  select coalesce(sum(used),0) into total_used from public.hc_ai_daily_quota where day=d;
  select coalesce(max(used),0) into user_used from public.hc_ai_daily_quota where day=d and user_id=p_user_id;
  delete from public.hc_ai_minute_quota where bucket < m - interval '1 day';
  select coalesce(max(used),0) into minute_used from public.hc_ai_minute_quota where bucket=m;
  if total_used >= 20 or user_used >= 5 or minute_used >= 4 then return false; end if;
  insert into public.hc_ai_minute_quota(bucket,used) values(m,1)
    on conflict(bucket) do update set used=public.hc_ai_minute_quota.used+1;
  insert into public.hc_ai_daily_quota(day,user_id,used) values(d,p_user_id,1)
    on conflict(day,user_id) do update set used=public.hc_ai_daily_quota.used+1;
  return true;
end;
$$;
revoke all on function public.hc_ai_reserve_quota(uuid) from public, anon, authenticated;
grant execute on function public.hc_ai_reserve_quota(uuid) to service_role;
commit;
