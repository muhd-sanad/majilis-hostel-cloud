begin;
create table if not exists hc14.plans23(student uuid, period date, fee uuid unique references public.hc_v7_fees(id) on delete cascade, yearly boolean not null,primary key(student,period));
alter table hc14.plans23 enable row level security;
create or replace function public.hc23_plan(p_students uuid[],p_label text,p_amount numeric,p_due date,p_period date,p_months int) returns int language plpgsql security definer set search_path='' as $$
declare sid uuid;i int;fid uuid; cents bigint;d date;period_start date; n int:=0;
begin
if public.hc_v7_duty_active(auth.uid(),'admin') is not true or coalesce(cardinality(p_students),0) not between 1 and 1000 or p_months is null or p_months not between 1 and 12 or p_amount is null or round(p_amount,2)<>p_amount or p_amount*100<p_months or p_due is null or p_period is null or (p_months>1 and p_period<>date_trunc('month',p_due)::date) then raise exception 'Check students, dates, months and amount';end if;
cents:=p_amount*100;
for sid in select distinct unnest(p_students) order by 1 loop
for i in 0..p_months-1 loop
period_start:=(date_trunc('month',p_period)+make_interval(months=>i))::date;
d:=(p_due+make_interval(months=>i))::date;
if exists(select from public.hc_v7_fees where student_id=sid and label like 'Monthly hostel fee · '||to_char(period_start,'Mon YYYY')||'%') then raise exception 'Monthly fee already exists for %',period_start;end if;
insert into hc14.plans23(student,period,yearly) values(sid,period_start,p_months>1) on conflict do nothing;
if not found then raise exception 'Existing fee plan for %. Check the student and month.',period_start;end if;
perform set_config('hc23.remaining',case when i>0 then 'yes' else 'no' end,true);
fid:=public.hc_v7_fee_create(sid,case when p_months=1 then p_label else 'Yearly hostel fee · '||(i+1)||'/'||p_months||' · '||to_char(d,'Mon YYYY')||case when trim(p_label)<>'' then ' · '||trim(p_label) else '' end end,(cents/p_months+case when i<cents%p_months then 1 else 0 end)/100.0,d);
update hc14.plans23 set fee=fid where student=sid and period=period_start;n:=n+1;
end loop;end loop;perform set_config('hc23.remaining','no',true);return n;end $$;
create or replace function public.hc23_update(p_id uuid,p_amount numeric,p_due date,p_old numeric,p_old_due date) returns void language plpgsql security definer set search_path='' as $$
begin
if public.hc_v7_duty_active(auth.uid(),'admin') is not true or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount or p_due is null then raise exception 'Invalid monthly update';end if;
perform 1 from public.hc_v7_fees where id=p_id for update;
update public.hc_v7_fees set amount=p_amount,due_date=p_due where id=p_id and amount=p_old and due_date=p_old_due and extended_until is null and label like 'Monthly hostel fee · %' and not exists(select from public.hc_v7_payments where fee_id=p_id);
if not found then raise exception 'Only unchanged, unpaid monthly fees without an extension can be edited';end if;
insert into public.hc_v7_fee_audit(fee_id,actor,event,details) values(p_id,auth.uid(),'monthly_update',jsonb_build_object('old',p_old,'amount',p_amount,'previous_due',p_old_due,'due',p_due));
end $$;
create or replace function public.hc23_received(p_from date,p_to date,p_mess boolean) returns jsonb language sql stable security definer set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('student',s.full_name,'fee',f.label,'amount',p.amount,'day',to_char(p.created_at at time zone 'Asia/Kolkata','DD Mon YYYY · HH24:MI')) order by p.created_at desc),'[]') from public.hc_v7_payments p join public.hc_v7_fees f on f.id=p.fee_id join public.students s on s.id=f.student_id where public.hc_v7_duty_active(auth.uid(),'admin') and (not p_mess or f.label ~* '^mess fees?([ ·]|$)') and (p.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to $$;

-- Direct family fee notifications have no mirrored source row. Resolve the student from the fee.
create or replace function hc14.resolve23() returns trigger language plpgsql security definer set search_path='' as $$
declare student_uid uuid;
begin
if tg_table_name='mail' and new.code='new' and current_setting('hc23.direct',true)='pending' then new.notice:='manual_pending';end if;
if new.fee is not null and new.src=new.uid then
select s.user_id into student_uid from public.hc_v7_fees f join public.students s on s.id=f.student_id join public.guardian_links g on g.student_id=s.id and g.guardian_user_id=new.uid and g.verified where f.id=new.fee;
if student_uid is not null then new.src:=student_uid;end if;end if;return new;end $$;
create or replace trigger resolve23 before insert on hc14.wa for each row execute function hc14.resolve23();
create or replace trigger resolve23 before insert on hc14.mail for each row execute function hc14.resolve23();
create or replace function public.hc23_send(p_request uuid,p_kind text,p_ids uuid[],p_title text,p_body text) returns jsonb language plpgsql security definer set search_path='' as $$
declare res jsonb; jobs uuid[]; n int;code text; emails int;phones int;
begin
if public.hc_v7_duty_active(auth.uid(),'admin') is not true then raise exception 'Master only';end if;
if p_kind='announcement' then return public.hc_v7_bulk_send(p_request,p_kind,p_ids,p_title,p_body);end if;
if p_kind is null or p_kind not in ('pending','overdue') or p_request is null or coalesce(cardinality(p_ids),0) not between 1 and 5000 then raise exception 'Invalid request';end if;
insert into public.hc_v7_broadcasts(request_id,actor,kind) values(p_request,auth.uid(),p_kind) on conflict do nothing;
if not found then select result into strict res from public.hc_v7_broadcasts where request_id=p_request and actor=auth.uid() and kind=p_kind;return res;end if;
code:=case when p_kind='pending' then 'new' else 'late' end;
perform set_config('hc23.direct',p_kind,true);
with targets as (select distinct x.id uid,f.id,f.label,f.amount-f.paid balance,coalesce(f.extended_until,f.due_date) due,f.student_name
from jsonb_to_recordset(public.hc_v7_bulk_targets(p_kind)) x(id uuid) join public.profiles pr on pr.id=x.id cross join public.hc_v7_fee_list() f join public.students s on s.id=f.student_id
where x.id=any(p_ids) and public.hc_v7_duty_active(s.user_id,'student') and f.amount>f.paid and (p_kind='pending' or f.status='overdue')
and ((pr.role='student' and s.user_id=x.id) or (pr.role='parent' and exists(select from public.guardian_links g where g.student_id=s.id and g.guardian_user_id=x.id and g.verified)))
and (select (settings->'rules'->code->>pr.role::text)::boolean from hc14.config)),
ins as (insert into public.hc_notifications(user_id,title,body,hc_v7_category,hc14_code,hc14_fee,hc14_due)
select uid,initcap(p_kind)||case when label ~* '^mess fees?([ ·]|$)' then ' mess fee' else ' hostel fee' end,student_name||' · '||label||' · ₹'||balance||' pending · Due '||to_char(due,'DD Mon YYYY'),'direct_broadcast',code,id,due from targets returning id,user_id)
select array_agg(id),count(distinct user_id) into jobs,n from ins;
perform set_config('hc23.direct','',true);
select count(*) into emails from hc14.mail where xmin::text=pg_current_xact_id()::text;
select count(*) into phones from hc14.wa where xmin::text=pg_current_xact_id()::text;
res:=jsonb_build_object('inboxes',(select count(*) from public.hc_notifications where id=any(jobs) and hc_v7_deleted_at is null),'queued',(select count(*) from public.hc53_push_queue where notification_id=any(jobs)),'skipped',(select count(distinct u) from unnest(p_ids) u)-n,'emails',emails,'phones',phones);
update public.hc_v7_broadcasts set result=res where request_id=p_request;return res;end $$;

-- Keep original queue validation. Use the existing one-variable announcement layout for mess notices only.
do $$begin if to_regprocedure('hc14.claim23_base()') is null then
alter function public.hc15_claim() set schema hc14;
alter function hc14.hc15_claim() rename to claim23_base;
end if;end $$;
revoke all on function hc14.claim23_base() from public,anon,authenticated,service_role;
create or replace function public.hc15_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare batch jsonb; j jsonb; outbox jsonb:='[]'; msg text;
begin
batch:=hc14.claim23_base();
for j in select value from jsonb_array_elements(batch) loop
select case w.code when 'paid' then 'Mess fee paid in full.' when 'partial' then 'Partial mess payment received.' when 'new' then 'Your mess fee notice is available.' when 'extended' then 'Your mess fee deadline has changed.' else case when w.code like 'late%' then 'Your mess fee is overdue.' else 'Please check your upcoming mess fee.' end end into msg
from hc14.wa w join public.hc_v7_fees f on f.id=w.fee where w.id=(j->>'id')::uuid and f.label ~* '^mess fees?([ ·]|$)';
if msg is not null then j:=j||jsonb_build_object('code','family','fee',false,'notice',msg||' Sign in to Majilis Hostel Cloud and open Mess fees for details. https://hostel.example.invalid/?view=mess#dashboard');end if;
outbox:=outbox||jsonb_build_array(j);end loop;return outbox;end $$;
revoke all on function public.hc15_claim() from public,anon,authenticated;
grant execute on function public.hc15_claim() to service_role;
revoke all on function public.hc23_plan(uuid[],text,numeric,date,date,int),public.hc23_update(uuid,numeric,date,numeric,date),public.hc23_received(date,date,boolean),public.hc23_send(uuid,text,uuid[],text,text) from public,anon;
grant execute on function public.hc23_plan(uuid[],text,numeric,date,date,int),public.hc23_update(uuid,numeric,date,numeric,date),public.hc23_received(date,date,boolean),public.hc23_send(uuid,text,uuid[],text,text) to authenticated;

create or replace function hc14.notice23() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.hc14_code='new' and current_setting('hc23.remaining',true)='yes' and new.hc_v7_category='fee' then return null;end if;
if exists(select from public.hc_v7_fees where id=new.hc14_fee and label ~* '^mess fees?([ ·]|$)') then
new.title:=replace(replace(new.title,'Hostel','Mess'),'hostel','mess');
new.body:=replace(new.body,'Hostel Fees','Mess fees');end if;return new;end $$;
create or replace trigger a_hc23_notice before insert on public.hc_notifications for each row when(new.hc14_fee is not null) execute function hc14.notice23();
do $$begin if to_regprocedure('hc14.mail23_base()') is null then
alter function public.hc14_claim() set schema hc14;
alter function hc14.hc14_claim() rename to mail23_base;
end if;end $$;
revoke all on function hc14.mail23_base() from public,anon,authenticated,service_role;
create or replace function public.hc14_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare batch jsonb;j jsonb;outbox jsonb:='[]';mess boolean;
begin
batch:=hc14.mail23_base();
for j in select value from jsonb_array_elements(batch) loop
if j->>'fee'='true' then
select f.label ~* '^mess fees?([ ·]|$)' into mess from hc14.mail m join public.hc_v7_fees f on f.id=m.fee where m.id=(j->>'id')::uuid;
if mess or j->>'notice'='manual_pending' then
j:=j||jsonb_build_object('code','fee_update','subject',case when mess then 'Mess fee update' else 'Pending hostel fee' end,'notice',case when mess then 'Sign in and open Mess fees for the latest payment details.' else 'Please review your outstanding balance and due date.' end);end if;
end if;
outbox:=outbox||jsonb_build_array(j);end loop;return outbox;end $$;
revoke all on function public.hc14_claim() from public,anon,authenticated;
grant execute on function public.hc14_claim() to service_role;
commit;
