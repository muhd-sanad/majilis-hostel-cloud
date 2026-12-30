begin;
set local lock_timeout='6s';
do $$ begin if to_regprocedure('public.hc13_grant(uuid,jsonb,jsonb)') is null or to_regprocedure('public.hc53_enqueue()') is null then raise exception 'RC13 and Firebase queue required';end if;end $$;
create schema if not exists hc14;
revoke all on schema hc14 from public,anon,authenticated;
create table if not exists hc14.config(id boolean primary key check(id),settings jsonb,revision bigint default 1);
create table if not exists hc14.events(code text primary key,title text,pos int unique);
insert into hc14.events values ('new','New hostel fee',1),('before7','Before due date',2),('before3','Before due date',3),('before1','Before due date',4),('due','Due today',5),('late','First overdue alert',6),('late3','Overdue',7),('late7','Overdue',8),('partial','Partial payment',9),('paid','Full payment',10),('extended','Deadline extended',11),('attendance','Attendance update',12),('move','Departure or return',13),('leave','Leave or late entry',14),('meal','Meal reminder',15),('family','Family announcement',16) on conflict do nothing;
insert into hc14.config(id,settings) select true,jsonb_build_object('time','09:00','enabled',false,'email',false,'limit',300,'rules',jsonb_object_agg(code,jsonb_build_object('student',true,'parent',true,'inbox',true,'push',true,'email',pos<=11,'day',case code when 'before7' then -7 when 'before3' then -3 when 'before1' then -1 when 'due' then 0 when 'late' then 1 when 'late3' then 3 when 'late7' then 7 end))) from hc14.events on conflict do nothing;
create table if not exists hc14.sent(fee uuid,due date,offset_days int,stamp timestamptz default now(),primary key(fee,due,offset_days));
create table if not exists hc14.mail(id uuid primary key default gen_random_uuid(),uid uuid,src uuid,fee uuid,due date,code text,created timestamptz default now(),state text default 'waiting',attempts integer default 0,next_at timestamptz default now(),started timestamptz,reason text);
create index if not exists mail_wait on hc14.mail(state,next_at);
create table if not exists hc14.sends(stamp timestamptz default now());
alter table hc14.config enable row level security;
alter table hc14.events enable row level security;
alter table hc14.sent enable row level security;
alter table hc14.mail enable row level security;
alter table hc14.sends enable row level security;
alter table public.hc_notifications add column if not exists hc14_code text,add column if not exists hc14_fee uuid,add column if not exists hc14_due date,add column if not exists hc14_push boolean;
create or replace function public.hc14_settings(p_save jsonb default null,p_revision bigint default null,p_test boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg hc14.config;e record;r jsonb;k text;days int[]:='{}';d integer;
begin
if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Active Master required';end if;
select * into cfg from hc14.config where id for update;
if p_save is not null then
if p_revision is distinct from cfg.revision then raise exception 'Settings changed. Reopen and try again.';end if;
if coalesce(p_save->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_save->>'limit','') !~ '^[1-9][0-9]{0,2}$' or (p_save->>'limit')::int>300 or jsonb_typeof(p_save->'enabled') is distinct from 'boolean' or jsonb_typeof(p_save->'email') is distinct from 'boolean' then raise exception 'Check schedule or email cap';end if;
for e in select * from hc14.events loop
r:=p_save->'rules'->e.code;
foreach k in array array['student','parent','push','inbox','email'] loop
if jsonb_typeof(r->k) is distinct from 'boolean' then raise exception 'Missing rule %',e.code;end if;end loop;
if e.pos between 2 and 8 then
d:=(r->>'day')::int;
if d is null or d not between -90 and 90 or d=any(days) or (e.pos<5 and d>=0) or (e.pos=5 and d<>0) or (e.pos=6 and d<>1) or (e.pos>6 and d<=1) then raise exception 'Use different days, 1–90 before or 2–90 after';end if;
days:=days||d;
elsif r->>'day' is not null then raise exception 'Unexpected schedule';end if;
end loop;
update hc14.config set settings=p_save,revision=revision+1 returning * into cfg;
end if;
if p_test then
if exists(select from hc14.mail where uid=auth.uid() and code='test' and created>now()-interval '1 minute') then raise exception 'Wait one minute between tests';end if;
insert into hc14.mail(uid,code) values(auth.uid(),'test');end if;
return jsonb_build_object('settings',cfg.settings,'revision',cfg.revision,'events',(select jsonb_agg(to_jsonb(x) order by pos) from hc14.events x),'used',(select count(*) from hc14.sends where stamp>now()-interval '24 hours'),'recent',(select jsonb_agg(t) from (select code,created,state,reason from hc14.mail order by created desc limit 10)t),'waiting',(select count(*) from hc14.mail where state='waiting'));
end $$;
create or replace function hc14.route() returns trigger language plpgsql security definer set search_path='' as $$
declare cfg jsonb;r jsonb;who text;origin_id uuid;
begin
new.hc14_code:=coalesce(new.hc14_code,case new.hc_v7_category when 'attendance' then 'attendance' when 'meal' then 'meal' when 'family_announcement' then 'family' when 'late_entry' then 'leave' when 'leave' then case when new.title in ('Hostel departure','Hostel return') then 'move' else 'leave' end end);
if new.hc14_code is null then return new;end if;
select role::text into who from public.profiles where id=new.user_id;
if who is null or who not in ('student','parent') then return new;end if;
select settings into cfg from hc14.config;r:=cfg->'rules'->new.hc14_code;
if not public.hc_v7_duty_active(new.user_id,who) or not coalesce((r->>who)::boolean,false) then
new.hc14_push:=false;new.hc_v7_deleted_at:=now();return new;end if;
new.hc14_push:=(r->>'push')::boolean;
if not (r->>'inbox')::boolean then new.hc_v7_deleted_at:=now();end if;
if (cfg->>'email')::boolean and (r->>'email')::boolean then
select user_id into origin_id from public.hc_notifications where id=new.hc_v7_source;
insert into hc14.mail(uid,src,fee,due,code) values(new.user_id,coalesce(origin_id,new.user_id),new.hc14_fee,new.hc14_due,new.hc14_code);end if;
return new;
end $$;
create or replace trigger hc14_route before insert on public.hc_notifications for each row execute function hc14.route();
create or replace function public.hc53_enqueue() returns trigger language plpgsql security definer set search_path='' as $$
begin if coalesce(new.hc14_push,true) then insert into public.hc53_push_queue(notification_id) values(new.id) on conflict do nothing;end if;return new;end $$;

create or replace function public.hc_v7_fee_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare f public.hc_v7_fees; subject text; detail text; uid uuid;event_code text;
begin
 if tg_table_name='hc_v7_payments' then
 select * into strict f from public.hc_v7_fees where id=new.fee_id;
 event_code:=case when (select sum(amount) from public.hc_v7_payments where fee_id=f.id)>=f.amount then 'paid' else 'partial' end;subject:='Hostel payment received';detail:='Payment received: ₹'||new.amount||'.';
 else
 f:=new;
 if tg_op='UPDATE' then
 if new.extended_until is not distinct from old.extended_until then return new;end if;
 event_code:='extended';subject:='Hostel fee deadline updated';
 else event_code:='new';subject:='New hostel fee';end if;
 detail:='Due on '||to_char(coalesce(f.extended_until,f.due_date),'DD Mon YYYY')||'.';
 end if;
 select user_id into uid from public.students where id=f.student_id;
 if public.hc_v7_duty_active(uid,'student') then
 insert into public.hc_notifications(user_id,title,body,hc_v7_category,hc14_code,hc14_fee,hc14_due) values(uid,subject,f.label||' · '||detail||' Open Hostel Fees for your current balance.','fee',event_code,f.id,coalesce(f.extended_until,f.due_date));
 end if;
 return new;
end $$;

create or replace function public.hc_v7_notification_mirror() returns trigger language plpgsql security definer set search_path='' as $$ begin
if new.hc_v7_source is not null or new.hc_v7_category not in ('leave','late_entry','meal','attendance','fee','family_announcement') then return new; end if;
insert into public.hc_notifications(user_id,title,body,created_at,hc_v7_category,hc_v7_source,hc14_code,hc14_fee,hc14_due)
select distinct g.guardian_user_id,new.title,s.full_name||': '||new.body,new.created_at,new.hc_v7_category,new.id,new.hc14_code,new.hc14_fee,new.hc14_due
from public.students s join public.profiles sp on sp.id=s.user_id and sp.role='student' join public.guardian_links g on g.student_id=s.id and g.verified is true join public.profiles p on p.id=g.guardian_user_id and p.role='parent'
where s.user_id=new.user_id and public.hc_v7_duty_active(p.id,'parent') and not exists(select 1 from public.hc_account_status a where a.user_id=p.id and a.status='blocked') and not exists(select 1 from public.hc_archived_accounts a where a.user_id=p.id)
on conflict (user_id,hc_v7_source) where hc_v7_source is not null do nothing;
return new; end $$;

create or replace function public.hc_v7_overdue_check() returns integer language plpgsql security definer set search_path='' as $$
declare t timestamp:=now() at time zone 'Asia/Kolkata';c jsonb;f record;k text;n int:=0;delta int;
begin
if not pg_try_advisory_xact_lock(14761287) then return 0;end if;
select settings into c from hc14.config;
if (c->>'enabled')::boolean and t::time<(c->>'time')::time then return 0;end if;
for f in select x.id,coalesce(x.extended_until,x.due_date) due,s.user_id,x.label,x.amount-coalesce((select sum(p.amount) from public.hc_v7_payments p where p.fee_id=x.id),0) bal from public.hc_v7_fees x join public.students s on s.id=x.student_id where (
 (coalesce(x.extended_until,x.due_date)<t::date and not exists(select from public.hc_v7_overdue_alerts a where a.fee_id=x.id and a.effective_due=coalesce(x.extended_until,x.due_date)))
 or ((c->>'enabled')::boolean and t::date-coalesce(x.extended_until,x.due_date) in (select (c->'rules'->e.code->>'day')::int from hc14.events e where e.pos between 2 and 8)
 and not exists(select from hc14.sent h where h.fee=x.id and h.due=coalesce(x.extended_until,x.due_date) and h.offset_days=t::date-h.due)))
 and public.hc_v7_duty_active(s.user_id,'student') order by x.id for update of x skip locked loop
select x.amount-coalesce((select sum(amount) from public.hc_v7_payments p where p.fee_id=x.id),0) into f.bal from public.hc_v7_fees x where x.id=f.id;
if f.bal<=0 then continue;end if;
delta:=t::date-f.due;
select e.code into k from hc14.events e where e.pos between 2 and 8 and (c->'rules'->e.code->>'day')::int=delta and (c->>'enabled')::boolean;
if delta>0 then
insert into public.hc_v7_overdue_alerts(fee_id,effective_due) values(f.id,f.due) on conflict do nothing;
if found then k:=coalesce(k,'late');elsif k='late' then continue;end if;
end if;
if k is null then continue;end if;
insert into hc14.sent(fee,due,offset_days) values(f.id,f.due,delta) on conflict do nothing;
if not found then continue;end if;
insert into public.hc_notifications(user_id,title,body,hc_v7_category,hc14_code,hc14_fee,hc14_due)
values(f.user_id,case when delta>0 then 'Emergency overdue fee' when delta=0 then 'Hostel fee due today' else 'Upcoming hostel fee' end,f.label||' · Outstanding ₹'||round(f.bal,2)||' · Due '||to_char(f.due,'DD Mon YYYY')||'. Open Hostel Fees for details.','fee',k,f.id,f.due);
n:=n+1;
end loop;return n;
end $$;
revoke all on function public.hc_v7_overdue_check() from public,anon,authenticated;
create or replace function public.hc14_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare m hc14.mail;c jsonb;r jsonb;who text;addr text;outbox jsonb:='[]';slots int;invalid boolean;
begin
if not pg_try_advisory_xact_lock(14761288) then return outbox;end if;
select settings into c from hc14.config;
delete from hc14.sends where stamp<=now()-interval '24 hours';
delete from hc14.mail where created<now()-interval '30 days';
update hc14.mail set state='unknown',reason='Check Brevo before resending' where state='sending' and started<now()-interval '10 minutes';
update hc14.mail set state='expired' where state='waiting' and created<now()-interval '48 hours';
select least(10,(c->>'limit')::int-count(*)) into slots from hc14.sends;
for m in select * from hc14.mail where state='waiting' and next_at<=now() order by created limit 100 for update skip locked loop
exit when slots<=0;
select p.role::text,lower(trim(u.email)) into who,addr from public.profiles p join auth.users u on u.id=p.id where p.id=m.uid and to_jsonb(u)->>'email_confirmed_at' is not null and to_jsonb(u)->>'deleted_at' is null;
invalid:=who is null or coalesce(addr,'') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or not public.hc_v7_duty_active(m.uid,who);
if m.code='test' then invalid:=invalid or who<>'admin';
else
r:=c->'rules'->m.code;
invalid:=invalid or not coalesce((c->>'email')::boolean and (r->>'email')::boolean and (r->>who)::boolean,false) or who not in ('student','parent');
if m.src<>m.uid then invalid:=invalid or who<>'parent' or not exists(select from public.guardian_links g join public.students s on s.id=g.student_id where s.user_id=m.src and g.guardian_user_id=m.uid and g.verified is true and public.hc_v7_duty_active(s.user_id,'student'));end if;
if m.code in ('before7','before3','before1','due','late3','late7') and (not (c->>'enabled')::boolean or (now() at time zone 'Asia/Kolkata')::date-m.due<>(r->>'day')::int) then invalid:=true;end if;
if m.fee is not null then
invalid:=invalid or not exists(select from public.hc_v7_fees f join public.students s on s.id=f.student_id where f.id=m.fee and s.user_id=m.src and (m.code in ('paid','partial') or (coalesce(f.extended_until,f.due_date)=m.due and f.amount>coalesce((select sum(p.amount) from public.hc_v7_payments p where p.fee_id=f.id),0))));
end if;
end if;
if invalid is not false then update hc14.mail set state='skipped',reason='Check confirmed email, access, rules or balance' where id=m.id;continue;end if;
insert into hc14.sends default values;slots:=slots-1;
update hc14.mail set state='sending',started=now(),attempts=attempts+1 where id=m.id;
outbox:=outbox||jsonb_build_array(jsonb_build_object('id',m.id,'email',addr,'fee',m.fee is not null,'subject',case when m.code='test' then 'Test email' when m.code in ('partial','paid') then 'Payment received' when m.fee is not null then 'Hostel fee update' else 'Hostel notice' end));
end loop;return outbox;
end $$;
create or replace function public.hc14_finish(p_id uuid,p_status integer) returns void language sql security definer set search_path='' as $$
update hc14.mail set state=case when p_status=201 then 'accepted' when p_status=429 and attempts<4 then 'waiting' when p_status=0 or p_status>=500 then 'unknown' else 'failed' end,reason=case when p_status<>201 then 'HTTP '||p_status end,next_at=now()+interval '15 minutes' where id=p_id and state='sending'
$$;
revoke all on function public.hc14_settings(jsonb,bigint,boolean),public.hc14_claim(),public.hc14_finish(uuid,integer) from public,anon,authenticated;
grant execute on function public.hc14_settings(jsonb,bigint,boolean) to authenticated;
grant execute on function public.hc14_claim(),public.hc14_finish(uuid,integer) to service_role;
revoke all on all functions in schema hc14 from public,anon,authenticated;

do $$ begin if exists(select from pg_extension where extname='pg_cron') then
perform cron.schedule('hc-v7-overdue','*/5 * * * *','select public.hc_v7_overdue_check()');
else raise warning 'Enable pg_cron for scheduling';end if;end $$;
commit;
