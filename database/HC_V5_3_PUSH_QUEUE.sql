BEGIN;
create table if not exists public.hc53_push_queue (
 notification_id uuid primary key references public.hc_notifications(id) on delete cascade,
 created_at timestamptz not null default now(), leased_until timestamptz, attempts int not null default 0, completed_at timestamptz
);
alter table public.hc53_push_queue enable row level security;
revoke all on public.hc53_push_queue from public, anon, authenticated;
grant select,update,delete on public.hc53_push_queue to service_role;
grant select,delete on public.hc_push_devices to service_role;
grant select on public.hc_notifications,public.hc_account_status to service_role;
create or replace function public.hc53_enqueue() returns trigger language plpgsql security definer set search_path='' as $$ begin
 insert into public.hc53_push_queue(notification_id) values(new.id) on conflict do nothing; return new; end $$;
revoke all on function public.hc53_enqueue() from public,anon,authenticated;
drop trigger if exists hc53_enqueue on public.hc_notifications;
create trigger hc53_enqueue after insert on public.hc_notifications for each row execute function public.hc53_enqueue();
create or replace function public.hc53_claim() returns setof public.hc53_push_queue language sql security definer set search_path='' as $$
 update public.hc53_push_queue q set leased_until=now()+interval '3 minutes', attempts=q.attempts+1
 where q.notification_id in (select x.notification_id from public.hc53_push_queue x where x.completed_at is null and x.attempts<5 and x.created_at>now()-interval '1 day' and (x.leased_until is null or x.leased_until<now()) order by x.created_at limit 10 for update skip locked) returning q.*;
$$;
revoke all on function public.hc53_claim() from public,anon,authenticated;
grant execute on function public.hc53_claim() to service_role;
COMMIT;
