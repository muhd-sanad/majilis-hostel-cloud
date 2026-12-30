begin;
set local lock_timeout='6s';
do $$ begin if to_regprocedure('public.hc14_settings(jsonb,bigint,boolean)') is null then raise exception 'RC14 required';end if;end $$;
create table if not exists hc14.wa(like hc14.mail including all);
alter table hc14.wa enable row level security;
alter table hc14.wa add column if not exists target text,add column if not exists notice text;
alter table hc14.mail add column if not exists notice text;
create table if not exists hc14.contact(uid uuid primary key references auth.users(id) on delete cascade,phone text,consent boolean,stamp timestamptz default now());
alter table hc14.contact enable row level security;
create or replace function public.hc15_phone(p_phone text default null,p_opt boolean default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();n text;
begin
if u is null or not (public.hc_v7_duty_active(u,'student') or public.hc_v7_duty_active(u,'parent') or exists(select from public.registration_requests where user_id=u and requested_role in ('student','parent') and status='pending' and hc_archived is not true)) then raise exception 'Student or parent only';end if;
if p_opt is not null then
 n:=regexp_replace(coalesce(p_phone,''),'[ ()-]','','g');
 if n ~ '^[6-9][0-9]{9}$' then n:='+91'||n;end if;
 if p_opt and n !~ '^\+[1-9][0-9]{10,14}$' then raise exception 'Enter 10 Indian digits or an international number starting with +';end if;
 if not p_opt then n:=null;end if;
 insert into hc14.contact(uid,phone,consent) values(u,n,p_opt) on conflict(uid) do update set phone=n,consent=p_opt,stamp=now();
 delete from public.hc_v7_verified_contacts where user_id=u and phone is distinct from n;
 update hc14.wa set state='cancelled' where uid=u and state='waiting' and target is distinct from n;
end if;
return (select jsonb_build_object('phone',coalesce(c.phone,v.phone),'consent',coalesce(c.consent,false),'verified',v.phone is not null and v.phone=c.phone and (case when v.verified_by is null then v.phone=p.phone else v.profile_phone_at_check is not distinct from p.phone end)) from (select u as id) x left join hc14.contact c on c.uid=x.id left join public.hc_v7_verified_contacts v on v.user_id=x.id left join public.profiles p on p.id=x.id);
end $$;
create or replace function public.hc15_verify(p_user uuid default null,p_expected text default null,p_remove boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare n text;
begin
if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Master only';end if;
if p_user is not null then
 select phone into n from hc14.contact where uid=p_user and consent for update;
 if n is null or n is distinct from p_expected then raise exception 'Number changed. Reload.';end if;
 perform public.hc_v7_contact_save(p_user,case when p_remove then null else n end,(select phone from public.hc_v7_verified_contacts where user_id=p_user),(select phone from public.profiles where id=p_user));
end if;
return coalesce((select jsonb_agg(jsonb_build_object('id',c.uid,'name',p.full_name,'role',p.role,'phone',c.phone,'verified',coalesce(v.phone=c.phone and (case when v.verified_by is null then v.phone=p.phone else v.profile_phone_at_check is not distinct from p.phone end),false)) order by c.stamp desc) from hc14.contact c join public.profiles p on p.id=c.uid left join public.hc_v7_verified_contacts v on v.user_id=c.uid where c.consent and public.hc_v7_duty_active(p.id,p.role::text)), '[]'::jsonb);
end $$;
revoke all on function public.hc15_verify(uuid,text,boolean),public.hc15_phone(text,boolean) from public,anon;
grant execute on function public.hc15_verify(uuid,text,boolean),public.hc15_phone(text,boolean) to authenticated;
update hc14.config set settings=settings||'{"whatsapp":false,"wa_limit":50}'::jsonb,revision=revision+1 where not settings?'whatsapp';
create or replace function hc14.dispatch_wa() returns trigger language plpgsql security definer set search_path='' as $$
declare c jsonb;r jsonb;who text;
begin
if new.hc14_code is null then return new;end if;
select settings into c from hc14.config;r:=c->'rules'->new.hc14_code;
select role::text into who from public.profiles where id=new.user_id;
if new.hc14_code in ('attendance','leave','meal','move') then return new;end if;
if (c->>'whatsapp')::boolean and (r->>'wa')::boolean and (r->>who)::boolean then
insert into hc14.wa(uid,src,fee,due,code,target,notice)
select new.user_id,coalesce((select user_id from public.hc_notifications where id=new.hc_v7_source),new.user_id),new.hc14_fee,new.hc14_due,new.hc14_code,t.phone,case when new.hc14_code='family' then new.title||' - '||new.body end
from hc14.contact t join public.hc_v7_verified_contacts v on v.user_id=t.uid and v.phone=t.phone where t.uid=new.user_id and t.consent;
end if;return new;
end $$;
create or replace trigger hc15_wa after insert on public.hc_notifications for each row execute function hc14.dispatch_wa();
create table if not exists hc14.wa_sends(stamp timestamptz default now());
alter table hc14.wa_sends enable row level security;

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
if new.hc14_code not in ('meal','attendance','move','leave') and (cfg->>'email')::boolean and (r->>'email')::boolean then
select user_id into origin_id from public.hc_notifications where id=new.hc_v7_source;
insert into hc14.mail(uid,src,fee,due,code,notice) values(new.user_id,coalesce(origin_id,new.user_id),new.hc14_fee,new.hc14_due,new.hc14_code,case when new.hc14_code='family' then new.title||E'\n'||new.body end);end if;
return new;
end $$;
create or replace function public.hc14_settings(p_save jsonb default null,p_revision bigint default null,p_test boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg hc14.config;e record;r jsonb;k text;days int[]:='{}';d integer;
begin
if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Active Master required';end if;
select * into cfg from hc14.config where id for update;
if p_save is not null then
if jsonb_typeof(p_save->'whatsapp') is distinct from 'boolean' or coalesce(p_save->>'wa_limit','') !~ '^[1-9][0-9]{0,3}$' then raise exception 'Enter a WhatsApp cap of 1 to 9999';end if;
if p_revision is distinct from cfg.revision then raise exception 'Settings changed. Reopen and try again.';end if;
if coalesce(p_save->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_save->>'limit','') !~ '^[1-9][0-9]{0,2}$' or (p_save->>'limit')::int>300 or jsonb_typeof(p_save->'enabled') is distinct from 'boolean' or jsonb_typeof(p_save->'email') is distinct from 'boolean' then raise exception 'Check schedule or email cap';end if;
for e in select * from hc14.events loop
r:=p_save->'rules'->e.code;
foreach k in array array['student','parent','push','inbox','email','wa'] loop
if jsonb_typeof(r->k) is distinct from 'boolean' then raise exception 'Missing rule %',e.code;end if;end loop;
if e.pos between 2 and 8 then
d:=(r->>'day')::int;
if d is null or d not between -90 and 90 or d=any(days) or (e.pos<5 and d>=0) or (e.pos=5 and d<>0) or (e.pos=6 and d<>1) or (e.pos>6 and d<=1) then raise exception 'Use different days, 1–90 before or 2–90 after';end if;
days:=days||d;
elsif r->>'day' is not null then raise exception 'Unexpected schedule';end if;
end loop;
update hc14.config set settings=p_save,revision=revision+1 where id is true and revision=p_revision returning * into cfg; if not found then raise exception 'Settings changed. Reload and retry.';end if;
end if;
if p_test then
if exists(select from hc14.mail where uid=auth.uid() and code='test' and created>now()-interval '1 minute') then raise exception 'Wait one minute between tests';end if;
insert into hc14.mail(uid,code) values(auth.uid(),'test');end if;
return jsonb_build_object('wa_waiting',(select count(*) from hc14.wa where state='waiting'),'wa_recent',(select jsonb_agg(t) from (select code,created,state,reason from hc14.wa order by created desc limit 10)t),'settings',cfg.settings,'revision',cfg.revision,'events',(select jsonb_agg(to_jsonb(x) order by pos) from hc14.events x),'used',(select count(*) from hc14.sends where stamp>now()-interval '24 hours'),'recent',(select jsonb_agg(t) from (select code,created,state,reason from hc14.mail order by created desc limit 10)t),'waiting',(select count(*) from hc14.mail where state='waiting'));
end $$;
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
outbox:=outbox||jsonb_build_array(jsonb_build_object('id',m.id,'email',addr,'notice',m.notice,'code',m.code,'fee',m.fee is not null,'subject',case when m.code='test' then 'Test email' when m.code in ('partial','paid') then 'Payment received' when m.fee is not null then 'Hostel fee update' else 'Hostel notice' end));
end loop;return outbox;
end $$;
create or replace function public.hc15_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare m hc14.wa;c jsonb;r jsonb;who text;addr text;outbox jsonb:='[]';slots int;invalid boolean;
begin
if not pg_try_advisory_xact_lock(14761588) then return outbox;end if;
select settings into c from hc14.config;
delete from hc14.wa_sends where stamp<=now()-interval '24 hours';
delete from hc14.wa where created<now()-interval '30 days';
update hc14.wa set state='unknown',reason='Check Meta before resending' where state='sending' and started<now()-interval '10 minutes';
update hc14.wa set state='expired' where state='waiting' and created<now()-interval '48 hours';
select least(10,(c->>'wa_limit')::int-count(*)) into slots from hc14.wa_sends;
for m in select * from hc14.wa where state='waiting' and next_at<=now() order by created limit 100 for update skip locked loop
exit when slots<=0;
select p.role::text,v.phone into who,addr from public.profiles p join hc14.contact t on t.uid=p.id and t.consent join public.hc_v7_verified_contacts v on v.user_id=t.uid and v.phone=t.phone where p.id=m.uid and v.phone=m.target and (case when v.verified_by is null then v.phone=p.phone else v.profile_phone_at_check is not distinct from p.phone end) and not exists(select from public.hc_v7_verified_contacts z where z.phone=v.phone and z.user_id<>v.user_id);
invalid:=who is null or not public.hc_v7_duty_active(m.uid,who);
if m.code='test' then invalid:=invalid or who<>'admin';
else
r:=c->'rules'->m.code;
invalid:=invalid or not coalesce((c->>'whatsapp')::boolean and (r->>'wa')::boolean and (r->>who)::boolean,false) or who not in ('student','parent');
if m.src<>m.uid then invalid:=invalid or who<>'parent' or not exists(select from public.guardian_links g join public.students s on s.id=g.student_id where s.user_id=m.src and g.guardian_user_id=m.uid and g.verified is true and public.hc_v7_duty_active(s.user_id,'student'));end if;
if m.code in ('before7','before3','before1','due','late3','late7') and (not (c->>'enabled')::boolean or (now() at time zone 'Asia/Kolkata')::date-m.due<>(r->>'day')::int) then invalid:=true;end if;
if m.fee is not null then
invalid:=invalid or not exists(select from public.hc_v7_fees f join public.students s on s.id=f.student_id where f.id=m.fee and s.user_id=m.src and (m.code in ('paid','partial') or (coalesce(f.extended_until,f.due_date)=m.due and f.amount>coalesce((select sum(p.amount) from public.hc_v7_payments p where p.fee_id=f.id),0))));
end if;
end if;
if invalid is not false then update hc14.wa set state='skipped',reason='Check verified WhatsApp, access, rules or balance' where id=m.id;continue;end if;
insert into hc14.wa_sends default values;slots:=slots-1;
update hc14.wa set state='sending',started=now(),attempts=attempts+1 where id=m.id;
outbox:=outbox||jsonb_build_array(jsonb_build_object('id',m.id,'phone',addr,'notice',m.notice,'code',m.code,'fee',m.fee is not null,'subject',case when m.code='test' then 'Test email' when m.code in ('partial','paid') then 'Payment received' when m.fee is not null then 'Hostel fee update' else 'Hostel notice' end));
end loop;return outbox;
end $$;
create or replace function public.hc15_finish(p_id uuid,p_status integer) returns void language sql security definer set search_path='' as $$
update hc14.wa set state=case when p_status=200 then 'accepted' when p_status=429 and attempts<4 then 'waiting' when p_status=0 or p_status>=500 then 'unknown' else 'failed' end,reason=case when p_status<>200 then 'HTTP '||p_status end,next_at=now()+interval '15 minutes' where id=p_id and state='sending'
$$;
create or replace function public.hc_v7_bulk_send(p_request uuid,p_kind text,p_ids uuid[],p_title text,p_body text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare jobs uuid[]; queued integer:=0; result_data jsonb; n int;
begin
 if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Master only';end if;
 if p_kind is null or p_kind not in ('pending','overdue','announcement') or p_request is null or coalesce(cardinality(p_ids),0) not between 1 and 5000 or array_position(p_ids,null) is not null then raise exception 'Select 1–5000 recipients';end if;
 if p_kind='announcement' and (coalesce(length(btrim(p_title)),0) not between 1 and 100 or coalesce(length(btrim(p_body)),0) not between 1 and 1000) then raise exception 'Enter a title and a message';end if;
 insert into public.hc_v7_broadcasts(request_id,actor,kind) values(p_request,auth.uid(),p_kind) on conflict do nothing;
 if not found then
 select result into result_data from public.hc_v7_broadcasts where request_id=p_request and actor=auth.uid();
 if result_data is null then raise exception 'Invalid request'; end if;
 return result_data;
 end if;
 select count(distinct v) into n from unnest(p_ids) v;
 with targets as (
 select * from jsonb_to_recordset(public.hc_v7_bulk_targets(p_kind)) as r(id uuid,students text,balance numeric,due date)
 where r.id=any(p_ids)
 ), sent as (
 insert into public.hc_notifications(user_id,title,body,hc_v7_category,hc14_code)
 select id,case when p_kind='pending' then 'Pending hostel fees' when p_kind='overdue' then 'Overdue hostel fees' else btrim(p_title) end,
 case when p_kind in ('pending','overdue') then students||E'\nSelected fee total: ₹'||round(balance,2)::text||E'\nEarliest due date: '||to_char(due,'DD Mon YYYY')||E'\nOpen Hostel Fees for details. Please clear the balance.' else btrim(p_body) end,
 'direct_broadcast',case when p_kind='announcement' then 'family' else null end from targets returning id
 ) select coalesce(array_agg(id),'{}'::uuid[]) into jobs from sent;
 if cardinality(jobs)>0 and to_regclass('public.hc53_push_queue') is not null then

 execute 'select count(*) from public.hc53_push_queue where notification_id=any($1)' into queued using jobs;
 end if;
 result_data:=jsonb_build_object('inboxes',(select count(*) from public.hc_notifications where id=any(jobs) and hc_v7_deleted_at is null),'queued',queued,'skipped',n-cardinality(jobs));
 update public.hc_v7_broadcasts set result=result_data where request_id=p_request;
 return result_data;
end $$;

revoke all on function public.hc15_claim(),public.hc15_finish(uuid,integer) from public,anon,authenticated;
grant execute on function public.hc15_claim(),public.hc15_finish(uuid,integer) to service_role;
revoke all on all functions in schema hc14 from public,anon,authenticated;
create or replace function public.hc15_staff(p_remove uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Master only';end if;
if p_remove is not null then
 if not public.hc_v7_duty_active(p_remove,'warden') then raise exception 'Active Matter required';end if;
 perform public.hc13_grant(p_remove,'{"attendance_manage":false,"attendance_delegate":false,"attendance_correct":false}'::jsonb,'{}'::jsonb);
end if;
return coalesce((select jsonb_agg(jsonb_build_object('name',p.full_name,'id',p.id,'role',p.role,'until',hp.hc13_until) order by p.full_name)
 from public.profiles p left join public.hc_user_permissions hp on hp.user_id=p.id and hp.permission='attendance_manage'
 where public.hc_v7_duty_active(p.id,p.role::text) and (p.role='admin' or (p.role='warden' and hp.enabled and (hp.hc13_until is null or hp.hc13_until>now())))), '[]'::jsonb);
end $$;
revoke all on function public.hc15_staff(uuid) from public,anon;
grant execute on function public.hc15_staff(uuid) to authenticated;

rollback;

