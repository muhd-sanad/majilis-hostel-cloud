-- STAGING ONLY. Requires existing V6.4.3 schema.
BEGIN;
-- V7.0 development preview, stage 1 only. Test on a staging database first.

CREATE OR REPLACE FUNCTION public.hc_v7_rep_attendance() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT coalesce(public.current_app_role()='student',false)
 AND public.hc_actor_not_archived()
 AND EXISTS (SELECT 1 FROM public.hc_account_status a WHERE a.user_id=auth.uid() AND a.status='active')
 AND EXISTS (SELECT 1 FROM public.students s JOIN public.hc_student_directory d ON lower(btrim(d.admission_number))=lower(btrim(s.admission_number)) WHERE s.user_id=auth.uid() AND public.hc_attendance_eligible(d.id))
 AND coalesce(public.hc_rep_active(),false);
$$;
REVOKE ALL ON FUNCTION public.hc_v7_rep_attendance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hc_v7_rep_attendance() TO authenticated;
CREATE OR REPLACE FUNCTION public.hc_v7_rep_register() RETURNS TABLE(student_id uuid, full_name text, admission_number text, status text, finalized boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE day date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 IF NOT coalesce(public.hc_v7_rep_attendance(),false) THEN RAISE EXCEPTION 'Active representative assignment required'; END IF;
 RETURN QUERY SELECT d.id,d.full_name,d.admission_number,
 CASE WHEN sess.attendance_date IS NOT NULL THEN coalesce(a.status,'not_recorded') WHEN public.hc_stage41_is_on_leave(d.id,day) THEN 'on_leave' ELSE 'absent' END,
 sess.attendance_date IS NOT NULL
 FROM public.hc_student_directory d LEFT JOIN public.hc_attendance_sessions sess ON sess.attendance_date=day
 LEFT JOIN public.hc_daily_attendance a ON a.student_id=d.id AND a.attendance_date=day
 WHERE public.hc_attendance_eligible(d.id) ORDER BY d.full_name;
END; $$;
REVOKE ALL ON FUNCTION public.hc_v7_rep_register() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hc_v7_rep_register() TO authenticated;
CREATE OR REPLACE FUNCTION public.hc_stage32_finalize(p_date date, p_present_ids jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                        DECLARE n integer;
                                        BEGIN
                                         IF NOT coalesce(public.hc_actor_not_archived() AND (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('attendance_manage'))),false) THEN
                                           RAISE EXCEPTION 'Attendance finalization denied';
                                            END IF;
                                             IF p_date IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
                                               RAISE EXCEPTION 'Only today can be finalized';
                                                END IF;
                                                 IF jsonb_typeof(p_present_ids) IS DISTINCT FROM 'array' THEN
                                                   RAISE EXCEPTION 'Invalid present student list';
                                                    END IF;
                                                     IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_present_ids) v WHERE jsonb_typeof(v)<>'string' OR
                                                        (v #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
                                                          RAISE EXCEPTION 'Invalid student ID';
                                                           END IF;
                                                            PERFORM pg_advisory_xact_lock(hashtext('hc_attendance_finalize'),(p_date-date '2000-01-01')::integer);
                                                             IF EXISTS (SELECT 1 FROM public.hc_attendance_sessions WHERE attendance_date=p_date) THEN
                                                               RAISE EXCEPTION 'Attendance already finalized; use authorized correction';
                                                                END IF;
                                                                 IF (SELECT count(*) FROM jsonb_array_elements_text(p_present_ids)) <>
                                                                     (SELECT count(DISTINCT v) FROM jsonb_array_elements_text(p_present_ids) v) THEN
                                                                       RAISE EXCEPTION 'Duplicate student IDs';
                                                                        END IF;
                                                                         IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_present_ids) v
                                                                             WHERE NOT public.hc_attendance_eligible(v::uuid)) THEN
                                                                               RAISE EXCEPTION 'Blocked, pending, or unknown student in attendance list';
                                                                                END IF;
                                                                                 IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_present_ids) v
                                                                                     WHERE public.hc_stage41_is_on_leave(v::uuid,p_date)) THEN
                                                                                       RAISE EXCEPTION 'On Leave student cannot be marked Present';
                                                                                        END IF;
                                                                                         SELECT count(*) INTO n FROM public.hc_student_directory d WHERE public.hc_attendance_eligible(d.id);
                                                                                          IF n=0 THEN RAISE EXCEPTION 'No eligible students; cannot finalize'; END IF;
                                                                                           INSERT INTO public.hc_daily_attendance(student_id,attendance_date,status,marked_by)
                                                                                            SELECT d.id,p_date,
                                                                                              CASE WHEN public.hc_stage41_is_on_leave(d.id,p_date) THEN 'on_leave'
                                                                                                     WHEN d.id::text IN (SELECT v FROM jsonb_array_elements_text(p_present_ids) v) THEN 'present'
                                                                                                            ELSE 'absent' END,auth.uid()
                                                                                                             FROM public.hc_student_directory d
                                                                                                              WHERE public.hc_attendance_eligible(d.id)
                                                                                                               ON CONFLICT(student_id,attendance_date) DO UPDATE
                                                                                                                SET status=excluded.status,marked_by=excluded.marked_by,updated_at=now();
                                                                                                                 INSERT INTO public.hc_attendance_sessions(attendance_date,finalized_by,student_count)
                                                                                                                  VALUES(p_date,auth.uid(),n);
                                                                                                                   RETURN n;
                                                                                                                   END $function$;

-- Review only; apply to staging after Stage 1. No production execution yet.

create table public.hc_v7_fees(id uuid primary key default gen_random_uuid(),student_id uuid not null references public.students(id),label text not null check(length(trim(label)) between 1 and 100),amount numeric(12,2) not null check(amount>0 and amount <> 'NaN'::numeric),due_date date not null,extended_until date check(extended_until>=due_date),created_by uuid not null,created_at timestamptz not null default now());
create table public.hc_v7_payments(id uuid primary key default gen_random_uuid(),fee_id uuid not null references public.hc_v7_fees(id),amount numeric(12,2) not null check(amount>0 and amount <> 'NaN'::numeric),recorded_by uuid not null,created_at timestamptz not null default now());
alter table public.hc_v7_fees enable row level security;
alter table public.hc_v7_payments enable row level security;
revoke all on public.hc_v7_fees,public.hc_v7_payments from public,anon,authenticated;
create function public.hc_v7_fee_manager() returns boolean language sql stable security definer set search_path='' as $$ select auth.uid() is not null and public.hc_actor_not_archived() and coalesce(public.hc_is_admin(),false) $$;
create function public.hc_v7_fee_list() returns table(id uuid,student_id uuid,student_name text,label text,amount numeric,paid numeric,due_date date,extended_until date,status text,phone text) language sql stable security definer set search_path='' as $$
select f.id,s.id,s.full_name,f.label,f.amount,p.paid,f.due_date,f.extended_until,case when p.paid>=f.amount then 'paid' when coalesce(f.extended_until,f.due_date)<(now() at time zone 'Asia/Kolkata')::date then 'overdue' when p.paid>0 then 'partial' else 'unpaid' end,case when public.hc_v7_fee_manager() then pr.phone else null end
from public.hc_v7_fees f join public.students s on s.id=f.student_id left join public.profiles pr on pr.id=s.user_id cross join lateral(select coalesce(sum(x.amount),0) paid from public.hc_v7_payments x where x.fee_id=f.id)p
where auth.uid() is not null and public.hc_actor_not_archived() and (public.hc_v7_fee_manager() or (public.current_app_role() in ('student','parent') and public.can_access_student(s.id))) order by f.due_date,s.full_name $$;
create function public.hc_v7_fee_students() returns table(id uuid,full_name text,admission_number text) language sql stable security definer set search_path='' as $$ select s.id,s.full_name,s.admission_number from public.students s join public.hc_student_directory d on lower(trim(d.admission_number))=lower(trim(s.admission_number)) where public.hc_v7_fee_manager() and public.hc_attendance_eligible(d.id) order by s.full_name $$;
create function public.hc_v7_fee_create(p_student uuid,p_label text,p_amount numeric,p_due date) returns uuid language plpgsql security definer set search_path='' as $$ declare v uuid; begin if not public.hc_v7_fee_manager() then raise exception 'Master only'; end if; if p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<=0 or round(p_amount,2)<>p_amount then raise exception 'Invalid fee amount'; end if; if not exists(select 1 from public.hc_v7_fee_students() s where s.id=p_student) then raise exception 'Student not eligible'; end if; insert into public.hc_v7_fees(student_id,label,amount,due_date,created_by) values(p_student,trim(p_label),p_amount,p_due,auth.uid()) returning id into v; return v; end $$;
create function public.hc_v7_fee_pay(p_fee uuid,p_amount numeric) returns void language plpgsql security definer set search_path='' as $$ declare total numeric; paid numeric; begin if not public.hc_v7_fee_manager() then raise exception 'Master only'; end if; select amount into total from public.hc_v7_fees where id=p_fee for update; if not found then raise exception 'Fee not found'; end if; select coalesce(sum(amount),0) into paid from public.hc_v7_payments where fee_id=p_fee; if p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<=0 or round(p_amount,2)<>p_amount or p_amount>total-paid then raise exception 'Invalid payment amount'; end if; insert into public.hc_v7_payments(fee_id,amount,recorded_by) values(p_fee,p_amount,auth.uid()); end $$;
create function public.hc_v7_fee_extend(p_fee uuid,p_until date) returns void language plpgsql security definer set search_path='' as $$ begin if not public.hc_v7_fee_manager() then raise exception 'Master only'; end if; if p_until is null or p_until<(now() at time zone 'Asia/Kolkata')::date then raise exception 'Invalid extension'; end if; update public.hc_v7_fees set extended_until=p_until where id=p_fee; if not found then raise exception 'Fee not found'; end if; end $$;
create function public.hc_v7_fee_history(p_fee uuid) returns table(amount numeric,created_at timestamptz) language sql stable security definer set search_path='' as $$ select p.amount,p.created_at from public.hc_v7_payments p where p.fee_id=p_fee and exists(select 1 from public.hc_v7_fee_list() f where f.id=p_fee) order by p.created_at desc $$;
revoke all on function public.hc_v7_fee_manager(),public.hc_v7_fee_list(),public.hc_v7_fee_students(),public.hc_v7_fee_create(uuid,text,numeric,date),public.hc_v7_fee_pay(uuid,numeric),public.hc_v7_fee_extend(uuid,date),public.hc_v7_fee_history(uuid) from public,anon;
grant execute on function public.hc_v7_fee_list(),public.hc_v7_fee_students(),public.hc_v7_fee_create(uuid,text,numeric,date),public.hc_v7_fee_pay(uuid,numeric),public.hc_v7_fee_extend(uuid,date),public.hc_v7_fee_history(uuid) to authenticated;

-- Staging review only. Apply after stages 1 and 2.

create table public.hc_v7_meal_days(meal_date date primary key, available text[] not null check(cardinality(available)<=10 and cardinality(available)>0), deadline timestamptz not null, closed boolean not null default false, updated_by uuid not null);
create table public.hc_v7_meal_choices(meal_date date references public.hc_v7_meal_days(meal_date), student_id uuid references public.students(id), meals text[] not null check(cardinality(meals)<=10), submitted_at timestamptz not null default now(), primary key(meal_date,student_id));
alter table public.hc_v7_meal_days enable row level security;
alter table public.hc_v7_meal_choices enable row level security;
revoke all on public.hc_v7_meal_days,public.hc_v7_meal_choices from public,anon,authenticated;
create function public.hc_v7_meal_staff() returns boolean language sql stable security definer set search_path='' as $$ select auth.uid() is not null and public.hc_actor_not_archived() and coalesce(public.current_app_role() in ('admin','principal','warden'),false) $$;
create function public.hc_v7_meal_config(p_date date,p_available text[],p_deadline timestamptz) returns void language plpgsql security definer set search_path='' as $$ begin
if not public.hc_v7_meal_staff() then raise exception 'Staff only'; end if;
if p_date is distinct from (now() at time zone 'Asia/Kolkata')::date+1 or p_deadline is null or p_deadline<=now() or p_deadline>(p_date::timestamp at time zone 'Asia/Kolkata') or exists(select from unnest(p_available) x where x !~ '^[a-z][a-z0-9 -]{0,29}$') or p_available is null or array_position(p_available,null) is not null or cardinality(p_available)<>(select count(distinct x) from unnest(p_available) x) then raise exception 'Invalid menu or deadline'; end if;
insert into public.hc_v7_meal_days values(p_date,p_available,p_deadline,false,auth.uid()) on conflict(meal_date) do update set available=excluded.available,deadline=excluded.deadline,updated_by=auth.uid() where not hc_v7_meal_days.closed and not exists(select 1 from public.hc_v7_meal_choices c where c.meal_date=p_date and not c.meals <@ p_available); if not found then raise exception 'Closed or existing selections conflict with menu'; end if; end $$;
create function public.hc_v7_meal_close(p_date date) returns void language plpgsql security definer set search_path='' as $$ begin if not public.hc_v7_meal_staff() then raise exception 'Staff only'; end if; update public.hc_v7_meal_days set closed=true where meal_date=p_date; end $$;
create function public.hc_v7_meal_submit(p_date date,p_meals text[]) returns void language plpgsql security definer set search_path='' as $$ declare d public.hc_v7_meal_days%rowtype; sid uuid; begin
if auth.uid() is null or not public.hc_actor_not_archived() or public.current_app_role() is distinct from 'student' then raise exception 'Student only'; end if;
select s.id into strict sid from public.students s where s.user_id=auth.uid() and exists(select 1 from public.hc_student_directory x where lower(trim(x.admission_number))=lower(trim(s.admission_number)) and public.hc_attendance_eligible(x.id));
select * into d from public.hc_v7_meal_days where meal_date=p_date for update;
if not found or d.closed or d.deadline<=clock_timestamp() or p_date is distinct from (now() at time zone 'Asia/Kolkata')::date+1 or p_meals is null or array_position(p_meals,null) is not null or not p_meals <@ d.available or cardinality(p_meals)<>(select count(distinct x) from unnest(p_meals) x) then raise exception 'Registration closed or invalid selection'; end if;
insert into public.hc_v7_meal_choices values(p_date,sid,p_meals,now()) on conflict(meal_date,student_id) do update set meals=excluded.meals,submitted_at=excluded.submitted_at; end $$;
create function public.hc_v7_meal_days_list() returns table(meal_date date,available text[],deadline timestamptz,closed boolean) language sql stable security definer set search_path='' as $$ select d.meal_date,d.available,d.deadline,d.closed or d.deadline<=now() from public.hc_v7_meal_days d where auth.uid() is not null and public.hc_actor_not_archived() and public.current_app_role() in ('admin','principal','warden','student','parent') order by d.meal_date desc $$;
create function public.hc_v7_meal_report(p_date date) returns table(student_id uuid,student_name text,admission_number text,room_number text,meals text[],submitted_at timestamptz) language sql stable security definer set search_path='' as $$ select s.id,s.full_name,s.admission_number,case when public.hc_v7_meal_staff() then (select max(x.room_number) from public.hc_student_directory x where lower(trim(x.admission_number))=lower(trim(s.admission_number)) having count(*)=1) end,c.meals,c.submitted_at from public.students s left join public.hc_v7_meal_choices c on c.student_id=s.id and c.meal_date=p_date where auth.uid() is not null and public.hc_actor_not_archived() and exists(select 1 from public.hc_v7_meal_days d where d.meal_date=p_date) and (public.hc_v7_meal_staff() or (public.current_app_role() in ('student','parent') and public.can_access_student(s.id))) and (c.student_id is not null or exists(select 1 from public.hc_student_directory x where lower(trim(x.admission_number))=lower(trim(s.admission_number)) and public.hc_attendance_eligible(x.id))) order by s.full_name $$;
revoke all on function public.hc_v7_meal_staff(),public.hc_v7_meal_config(date,text[],timestamptz),public.hc_v7_meal_close(date),public.hc_v7_meal_submit(date,text[]),public.hc_v7_meal_days_list(),public.hc_v7_meal_report(date) from public,anon;
grant execute on function public.hc_v7_meal_config(date,text[],timestamptz),public.hc_v7_meal_close(date),public.hc_v7_meal_submit(date,text[]),public.hc_v7_meal_days_list(),public.hc_v7_meal_report(date) to authenticated;

-- Review only. Apply after stages 1–3 in a test database.

alter table public.hc_notifications add column if not exists hc_v7_category text not null default 'ordinary', add column if not exists hc_v7_source uuid, add column if not exists hc_v7_deleted_at timestamptz;
create unique index if not exists hc_v7_mirror_once on public.hc_notifications(user_id,hc_v7_source) where hc_v7_source is not null;
create function public.hc_v7_notification_delete(p_id uuid default null) returns integer language plpgsql security definer set search_path='' as $$
declare n integer; begin
if auth.uid() is null or public.current_app_role() is null or not public.hc_actor_not_archived() then raise exception 'Access denied'; end if;
update public.hc_notifications set hc_v7_deleted_at=now() where user_id=auth.uid() and hc_v7_deleted_at is null and (p_id is null or id=p_id);
get diagnostics n=row_count; return n; end $$;
create function public.hc_v7_notification_mirror() returns trigger language plpgsql security definer set search_path='' as $$ begin
if new.hc_v7_source is not null or new.hc_v7_category not in ('leave','late_entry','meal','attendance','fee','family_announcement') then return new; end if;
insert into public.hc_notifications(user_id,title,body,created_at,hc_v7_category,hc_v7_source)
select distinct g.guardian_user_id,new.title,s.full_name||': '||new.body,new.created_at,new.hc_v7_category,new.id
from public.students s join public.profiles sp on sp.id=s.user_id and sp.role='student' join public.guardian_links g on g.student_id=s.id and g.verified is true join public.profiles p on p.id=g.guardian_user_id and p.role='parent'
where s.user_id=new.user_id and not exists(select 1 from public.hc_account_status a where a.user_id=p.id and a.status='blocked') and not exists(select 1 from public.hc_archived_accounts a where a.user_id=p.id)
on conflict (user_id,hc_v7_source) where hc_v7_source is not null do nothing;
return new; end $$;
create trigger hc_v7_mirror after insert on public.hc_notifications for each row execute function public.hc_v7_notification_mirror();
-- Existing event producer: preserve recipient rules; classify only known student events.
CREATE OR REPLACE FUNCTION public.hc49_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t text; b text; staff boolean:=false; parents boolean:=false; student boolean:=false; sid uuid; requester uuid;
BEGIN
 IF TG_TABLE_NAME='hc_leave_requests' THEN
 sid:=NEW.student_id; requester:=NEW.requested_by;
 IF TG_OP='INSERT' THEN t:='New leave request'; parents:=true;
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN t:='Leave request: '||replace(NEW.status,'_',' '); staff:=NEW.status='pending_final'; student:=true;
 ELSE RETURN NEW; END IF;
 ELSIF TG_TABLE_NAME='hc_late_entry' THEN
 sid:=NEW.student_id; requester:=NEW.requested_by;
 IF TG_OP='INSERT' THEN t:='New late entry request'; staff:=NEW.status='pending'; student:=NOT staff;
 ELSIF NEW.arrived_at IS DISTINCT FROM OLD.arrived_at THEN t:='Late entry: arrived'; student:=true;
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN t:='Late entry: '||NEW.status; student:=true;
 ELSIF NEW.allowed_time IS DISTINCT FROM OLD.allowed_time THEN t:='Late entry deadline updated'; student:=true;
 ELSE RETURN NEW; END IF;
 ELSE RETURN NEW; END IF;
 b:='Open Hostel Cloud to view the details.';
 INSERT INTO public.hc_notifications(user_id,title,body,hc_v7_category)
 SELECT DISTINCT p.id,t,b,CASE WHEN p.role='student' THEN CASE WHEN TG_TABLE_NAME='hc_leave_requests' THEN 'leave' ELSE 'late_entry' END ELSE 'ordinary' END FROM public.profiles p
 WHERE NOT EXISTS(SELECT 1 FROM public.hc_account_status a WHERE a.user_id=p.id AND a.status='blocked') AND (
 (staff AND (p.role='admin' OR (TG_TABLE_NAME='hc_late_entry' AND p.role='warden') OR (TG_TABLE_NAME='hc_leave_requests' AND (p.role='principal' OR (p.role='warden' AND EXISTS(SELECT 1 FROM public.hc_user_permissions u WHERE u.user_id=p.id AND u.permission='leave_final_approve' AND u.enabled))))))
 OR (student AND (p.id=requester OR EXISTS(SELECT 1 FROM public.students s JOIN public.hc_student_directory d ON d.admission_number=s.admission_number WHERE d.id=sid AND s.user_id=p.id)))
 OR (parents AND EXISTS(SELECT 1 FROM public.guardian_links g JOIN public.students s ON s.id=g.student_id JOIN public.hc_student_directory d ON d.admission_number=s.admission_number WHERE d.id=sid AND g.guardian_user_id=p.id AND g.verified)));
 RETURN NEW;
END $function$
;
create or replace function public.hc46_read() returns void language sql security definer set search_path='' as $$ update public.hc_notifications set read_at=now() where user_id=auth.uid() and read_at is null and hc_v7_deleted_at is null and public.current_app_role() is not null and public.hc_actor_not_archived() $$;
create or replace function public.hc52_read_one(p_id uuid) returns void language sql security definer set search_path='' as $$ update public.hc_notifications set read_at=now() where id=p_id and user_id=auth.uid() and read_at is null and hc_v7_deleted_at is null and public.current_app_role() is not null and public.hc_actor_not_archived() $$;
revoke all on function public.hc_v7_notification_delete(uuid),public.hc_v7_notification_mirror() from public,anon,authenticated;
grant execute on function public.hc_v7_notification_delete(uuid) to authenticated;

-- Apply only in staging after stages 1–4.

create table public.hc_v7_reminder_log(id uuid primary key default gen_random_uuid(),fee_id uuid not null references public.hc_v7_fees(id),recipient_id uuid not null,prepared_by uuid not null,prepared_at timestamptz not null default now());
alter table public.hc_v7_reminder_log enable row level security;
revoke all on public.hc_v7_reminder_log from public,anon,authenticated;
create table public.hc_v7_verified_contacts(user_id uuid primary key references auth.users(id) on delete cascade, phone text not null check(phone ~ '^\+[1-9][0-9]{10,14}$'), verified_at timestamptz not null default now());
alter table public.hc_v7_verified_contacts enable row level security;
revoke all on public.hc_v7_verified_contacts from public,anon,authenticated;
create function public.hc_v7_reminder_targets() returns table(fee_id uuid,student_name text,label text,balance numeric,recipient_id uuid,recipient_name text,recipient_role text,phone text) language sql stable security definer set search_path='' as $$
select f.id,f.student_name,f.label,f.amount-f.paid,p.id,p.full_name,p.role,p.phone from public.hc_v7_fee_list() f join public.students s on s.id=f.student_id join public.profiles p on (p.role='student' and p.id=s.user_id) or (p.role='parent' and exists(select 1 from public.guardian_links g where g.student_id=s.id and g.guardian_user_id=p.id and g.verified is true)) where public.hc_v7_fee_manager() and exists(select from public.hc_v7_verified_contacts v where v.user_id=p.id and v.phone=p.phone) and f.status='overdue' and not exists(select 1 from public.hc_archived_accounts a where a.user_id=p.id) and not exists(select 1 from public.hc_account_status a where a.user_id=p.id and a.status='blocked') order by f.student_name,p.role,p.full_name $$;
create function public.hc_v7_reminder_prepare(p_fee uuid,p_recipient uuid) returns void language plpgsql security definer set search_path='' as $$ begin if not public.hc_v7_fee_manager() or not exists(select 1 from public.hc_v7_reminder_targets() t where t.fee_id=p_fee and t.recipient_id=p_recipient and length(regexp_replace(coalesce(t.phone,''),'[^0-9]','','g')) between 10 and 15) then raise exception 'Recipient unavailable'; end if; insert into public.hc_v7_reminder_log(fee_id,recipient_id,prepared_by) values(p_fee,p_recipient,auth.uid()); end $$;
create function public.hc_v7_reminder_history() returns table(fee_id uuid,recipient_id uuid,prepared_at timestamptz) language sql stable security definer set search_path='' as $$ select l.fee_id,l.recipient_id,l.prepared_at from public.hc_v7_reminder_log l where public.hc_v7_fee_manager() order by l.prepared_at desc limit 500 $$;
revoke all on function public.hc_v7_reminder_targets(),public.hc_v7_reminder_prepare(uuid,uuid),public.hc_v7_reminder_history() from public,anon;
grant execute on function public.hc_v7_reminder_targets(),public.hc_v7_reminder_prepare(uuid,uuid),public.hc_v7_reminder_history() to authenticated;

-- Staging only; requires stages 1–5.

create table public.hc_v7_meal_reminder_log(meal_date date not null references public.hc_v7_meal_days(meal_date), student_id uuid not null references public.students(id), reminded_at timestamptz not null default now(), reminded_by uuid not null, primary key(meal_date,student_id));
alter table public.hc_v7_meal_reminder_log enable row level security;
revoke all on public.hc_v7_meal_reminder_log from public,anon,authenticated;
create function public.hc_v7_meal_remind(p_date date) returns integer language plpgsql security definer set search_path='' as $$
declare d public.hc_v7_meal_days%rowtype; n integer;
begin
if not public.hc_v7_meal_staff() then raise exception 'Staff only'; end if;
select * into d from public.hc_v7_meal_days where meal_date=p_date for update;
if not found or d.closed or d.deadline<=clock_timestamp() or p_date is distinct from (now() at time zone 'Asia/Kolkata')::date+1 then raise exception 'Registration is not open'; end if;
with targets as (
 insert into public.hc_v7_meal_reminder_log(meal_date,student_id,reminded_by)
 select p_date,s.id,auth.uid() from public.students s where s.user_id is not null
 and exists(select 1 from public.hc_student_directory x where lower(trim(x.admission_number))=lower(trim(s.admission_number)) and public.hc_attendance_eligible(x.id))
 and not exists(select 1 from public.hc_archived_accounts a where a.user_id=s.user_id)
 and not exists(select 1 from public.hc_v7_meal_choices c where c.meal_date=p_date and c.student_id=s.id)
 on conflict do nothing returning student_id
)
insert into public.hc_notifications(user_id,title,body,hc_v7_category)
select distinct s.user_id,'Meal registration reminder','Please submit your meal choices for '||p_date::text||' before the deadline, even if you need no meals.','meal' from targets t join public.students s on s.id=t.student_id;
get diagnostics n=row_count; return n;
end $$;
revoke all on function public.hc_v7_meal_remind(date) from public,anon;
grant execute on function public.hc_v7_meal_remind(date) to authenticated;

-- Stage 7: permission hardening; existing role restrictions preserved.

CREATE OR REPLACE FUNCTION public.hc_has_permission(p_permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                              SELECT auth.uid() IS NOT NULL AND public.hc_actor_not_archived()
                                                  AND NOT EXISTS (
                                                        SELECT 1
                                                              FROM public.hc_account_status s
                                                                    WHERE s.user_id = auth.uid()
                                                                            AND s.status = 'blocked'
                                                                                )
                                                                                    AND (
                                                                                          public.hc_is_admin()
                                                                                                OR EXISTS (
                                                                                                        SELECT 1
                                                                                                                FROM public.hc_user_permissions hp
                                                                                                                        JOIN public.profiles p
                                                                                                                                  ON p.id = hp.user_id
                                                                                                                                          WHERE hp.user_id = auth.uid()
                                                                                                                                                    AND p.role IN (
                                                                                                                                                                'warden',
                                                                                                                                                                            'student',
                                                                                                                                                                                        'parent',
                                                                                                                                                                                                    'principal'
                                                                                                                                                                                                              )
                                                                                                                                                                                                                        AND hp.permission = p_permission
                                                                                                                                                                                                                                  AND hp.enabled = true
                                                                                                                                                                                                                                        )
                                                                                                                                                                                                                                            );
                                                                                                                                                                                                                                            $function$;
CREATE OR REPLACE FUNCTION public.hc_set_user_permissions(p_user_id uuid, p_permissions jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 DECLARE item record;
 BEGIN
  IF NOT (public.hc_is_admin() AND public.hc_actor_not_archived()) THEN RAISE EXCEPTION 'Master access required'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user_id AND role IN ('warden','student','parent','principal')) THEN RAISE EXCEPTION 'Target must have an active non-Master role'; END IF;
    IF jsonb_typeof(p_permissions) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_each(p_permissions) e WHERE e.key NOT IN ('students_view','attendance_manage','attendance_correct','movement_manage','leave_view','reports_view','room_verify','room_change_approve','leave_final_approve','complaints_view','parent_link_manage','attendance_delegate') OR jsonb_typeof(e.value)<>'boolean') THEN RAISE EXCEPTION 'Invalid permissions'; END IF;
     IF (coalesce((p_permissions->>'attendance_delegate')::boolean,false) OR coalesce((p_permissions->>'leave_final_approve')::boolean,false) OR coalesce((p_permissions->>'complaints_view')::boolean,false) OR coalesce((p_permissions->>'parent_link_manage')::boolean,false)) AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user_id AND role='warden') THEN RAISE EXCEPTION 'Special permissions may only be granted to Wardens'; END IF;
      IF EXISTS (SELECT 1 FROM jsonb_each(p_permissions) e WHERE e.value='true'::jsonb) AND (EXISTS (SELECT 1 FROM public.hc_archived_accounts WHERE user_id=p_user_id) OR EXISTS (SELECT 1 FROM public.hc_account_status WHERE user_id=p_user_id AND status='blocked')) THEN RAISE EXCEPTION 'Inactive target'; END IF;
    FOR item IN SELECT key,value FROM jsonb_each(p_permissions) LOOP
        INSERT INTO public.hc_user_permissions(user_id,permission,enabled,updated_by)
          VALUES(p_user_id,item.key,(item.value::text)::boolean,auth.uid())
            ON CONFLICT(user_id,permission) DO UPDATE SET enabled=excluded.enabled,updated_at=now(),updated_by=excluded.updated_by;
             END LOOP;
             END; $function$;
CREATE OR REPLACE FUNCTION public.hc_get_user_permissions(p_user_id uuid)
 RETURNS TABLE(permission text, enabled boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
      begin
       if auth.uid() is null or not public.hc_actor_not_archived() then raise exception 'Authentication required'; end if;
        if not (public.hc_is_admin() or auth.uid() = p_user_id) then
           raise exception 'Not authorized';
            end if;
             return query select hp.permission,hp.enabled from public.hc_user_permissions hp where hp.user_id=p_user_id;
             end; $function$;
REVOKE ALL ON FUNCTION public.hc_has_permission(text), public.hc_set_user_permissions(uuid,jsonb), public.hc_get_user_permissions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hc_has_permission(text), public.hc_set_user_permissions(uuid,jsonb), public.hc_get_user_permissions(uuid) TO authenticated;


-- RC1: archived accounts must not retain role-based access.
CREATE OR REPLACE FUNCTION public.current_app_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT p.role FROM public.profiles p WHERE p.id=auth.uid()
 AND public.hc_actor_not_archived()
 AND NOT EXISTS (SELECT 1 FROM public.hc_account_status s WHERE s.user_id=p.id AND s.status='blocked') LIMIT 1;
$$;
CREATE OR REPLACE FUNCTION public.hc_is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT coalesce(public.current_app_role()='admin',false);
$$;
CREATE OR REPLACE FUNCTION public.hc_rep_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT coalesce(public.current_app_role()='student',false) AND EXISTS (
 SELECT 1 FROM public.hc_representative_grants g WHERE g.student_user_id=auth.uid()
 AND g.revoked_at IS NULL AND g.expires_at>now());
$$;

CREATE OR REPLACE FUNCTION public.hc_stage32_correct(p_student_id uuid, p_date date, p_status text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                            declare old_value text;
                                                            BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                                             if not (public.hc_is_admin() or (public.current_app_role()='warden' and public.hc_has_permission('attendance_correct'))) then
                                                               raise exception 'Separate attendance correction permission required'; end if;
                                                                if public.hc_stage41_is_on_leave(p_student_id,p_date) then raise exception 'On Leave attendance is protected'; end if;
                                                                 if p_status is null or p_status not in ('present','absent') then raise exception 'Invalid attendance status'; end if;
                                                                  if length(trim(coalesce(p_reason,'')))<10 or length(p_reason)>1000 then
                                                                    raise exception 'Correction reason is compulsory (10–1000 characters)'; end if;
                                                                     if p_date is null or p_date>(now() at time zone 'Asia/Kolkata')::date then
                                                                       raise exception 'Invalid correction date'; end if;
                                                                        perform pg_advisory_xact_lock(hashtext('hc_attendance_finalize'),(p_date-date '2000-01-01')::integer);
                                                                         if not exists(select 1 from public.hc_attendance_sessions where attendance_date=p_date) then
                                                                           raise exception 'Only finalized attendance can be corrected'; end if;
                                                                            select status into old_value from public.hc_daily_attendance
                                                                             where student_id=p_student_id and attendance_date=p_date for update;
                                                                              if old_value is null then raise exception 'No finalized record for student'; end if;
                                                                               if old_value=p_status then raise exception 'Choose a different attendance status'; end if;
                                                                                update public.hc_daily_attendance set status=p_status,marked_by=auth.uid(),updated_at=now()
                                                                                 where student_id=p_student_id and attendance_date=p_date;
                                                                                  insert into public.hc_attendance_corrections(student_id,attendance_date,old_status,new_status,reason,corrected_by)
                                                                                   values(p_student_id,p_date,old_value,p_status,trim(p_reason),auth.uid());
                                                                                   end $function$;

CREATE OR REPLACE FUNCTION public.hc_stage32_get_session(p_date date)
 RETURNS TABLE(finalized boolean, finalized_at timestamp with time zone, finalized_by uuid, student_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                      BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                       if not (public.hc_is_admin() or (public.current_app_role()='warden' and
                                         (public.hc_has_permission('attendance_manage') or public.hc_has_permission('attendance_correct')))) then
                                           raise exception 'Attendance access denied'; end if;
                                            return query select true,s.finalized_at,s.finalized_by,s.student_count
                                             from public.hc_attendance_sessions s where s.attendance_date=p_date;
                                             end $function$;

CREATE OR REPLACE FUNCTION public.hc_stage3_get_attendance(p_date date)
 RETURNS TABLE(student_id uuid, status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                             BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                              if not (public.hc_is_admin() or (public.current_app_role()='warden' and
                                                (public.hc_has_permission('attendance_manage') or public.hc_has_permission('attendance_correct')))) then
                                                  raise exception 'Attendance access denied'; end if;
                                                   return query select a.student_id,a.status from public.hc_daily_attendance a where a.attendance_date=p_date;
                                                   end $function$;

CREATE OR REPLACE FUNCTION public.hc_stage3_list_students()
 RETURNS TABLE(id uuid, admission_number text, full_name text, room_number text, course text, academic_year text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                 IF NOT (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('students_view'))) THEN
                                   RAISE EXCEPTION 'Student directory access denied';
                                    END IF;
                                     RETURN QUERY SELECT d.id,d.admission_number,d.full_name,d.room_number,d.course,d.academic_year
                                      FROM public.hc_student_directory d
                                       WHERE public.hc_attendance_eligible(d.id)
                                        ORDER BY d.full_name LIMIT 5000;
                                        END $function$;

CREATE OR REPLACE FUNCTION public.hc48_list_complaints()
 RETURNS TABLE(id uuid, student_name text, category text, description text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
                   DECLARE v_role text;
                   BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
                     SELECT p.role INTO v_role FROM public.profiles p WHERE p.id=auth.uid();
                      IF v_role NOT IN ('student','admin','principal','warden') OR (v_role='warden' AND NOT EXISTS(SELECT 1 FROM public.hc_user_permissions hp WHERE hp.user_id=auth.uid() AND hp.permission='complaints_view' AND hp.enabled)) THEN RAISE EXCEPTION 'Complaint viewing not permitted'; END IF;
                       RETURN QUERY SELECT c.id,coalesce(p.full_name,'Student')::text,c.category,c.description,c.created_at
                        FROM public.hc_complaints c LEFT JOIN public.profiles p ON p.id=c.student_user_id
                         WHERE v_role IN ('admin','principal') OR (v_role='warden' AND EXISTS(SELECT 1 FROM public.hc_user_permissions hp WHERE hp.user_id=auth.uid() AND hp.permission='complaints_view' AND hp.enabled)) OR c.student_user_id=auth.uid()
                          ORDER BY c.created_at DESC LIMIT 500;
                          END $function$;

CREATE OR REPLACE FUNCTION public.hc_stage32_correction_history(p_date date)
 RETURNS TABLE(student_id uuid, old_status text, new_status text, reason text, corrected_at timestamp with time zone, corrected_by uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                                                                                   BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                                                                                                    if not (public.hc_is_admin() or (public.current_app_role()='warden' and
                                                                                                                      (public.hc_has_permission('attendance_manage') or public.hc_has_permission('attendance_correct')))) then
                                                                                                                        raise exception 'Attendance history access denied'; end if;
                                                                                                                         return query select c.student_id,c.old_status,c.new_status,c.reason,c.corrected_at,c.corrected_by
                                                                                                                          from public.hc_attendance_corrections c where c.attendance_date=p_date order by c.corrected_at desc limit 500;
                                                                                                                          end $function$;

CREATE OR REPLACE FUNCTION public.hc_stage33_review_room(p_request_id uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                    DECLARE req public.hc_room_change_requests%ROWTYPE;
                                                    BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                                     IF NOT (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('room_change_approve'))) THEN
                                                      RAISE EXCEPTION 'Room change approval permission required'; END IF;
                                                       SELECT * INTO req FROM public.hc_room_change_requests WHERE id=p_request_id FOR UPDATE;
                                                        IF NOT FOUND OR req.status<>'pending' THEN RAISE EXCEPTION 'Request is no longer pending'; END IF;
                                                         IF p_approve IS NULL THEN RAISE EXCEPTION 'Decision required'; END IF;
                                                          IF p_approve THEN
                                                            UPDATE public.hc_student_directory SET room_number=req.requested_room,updated_at=now() WHERE id=req.student_id;
                                                              INSERT INTO public.hc_room_allocations(student_id,verified,verified_by,verified_at)
                                                                VALUES(req.student_id,true,auth.uid(),now()) ON CONFLICT(student_id) DO UPDATE
                                                                  SET verified=true,verified_by=auth.uid(),verified_at=now(),updated_at=now();
                                                                   END IF;
                                                                    UPDATE public.hc_room_change_requests SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
                                                                     reviewed_by=auth.uid(),reviewed_at=now() WHERE id=p_request_id;
                                                                     END $function$;

CREATE OR REPLACE FUNCTION public.hc_stage33_room_queue()
 RETURNS TABLE(id uuid, student_id uuid, full_name text, old_room text, requested_room text, reason text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                               BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                                IF NOT (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('room_change_approve'))) THEN
                                                 RAISE EXCEPTION 'Room change approval permission required'; END IF;
                                                  RETURN QUERY SELECT r.id,r.student_id,d.full_name,r.old_room,r.requested_room,r.reason,r.created_at
                                                   FROM public.hc_room_change_requests r JOIN public.hc_student_directory d ON d.id=r.student_id
                                                    WHERE r.status='pending' ORDER BY r.created_at;
                                                    END $function$;

CREATE OR REPLACE FUNCTION public.hc_stage33_room_status()
 RETURNS TABLE(student_id uuid, verified boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                                            BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                                                             IF NOT (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('students_view'))) THEN
                                                                              RAISE EXCEPTION 'Student directory permission required'; END IF;
                                                                               RETURN QUERY SELECT d.id,coalesce(a.verified,false) FROM public.hc_student_directory d
                                                                                LEFT JOIN public.hc_room_allocations a ON a.student_id=d.id;
                                                                                END $function$;

CREATE OR REPLACE FUNCTION public.hc_stage33_verify_room(p_student_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                                     BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                                                      IF NOT (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('room_verify'))) THEN
                                                                       RAISE EXCEPTION 'Room verification permission required'; END IF;
                                                                        IF NOT EXISTS (SELECT 1 FROM public.hc_student_directory WHERE id=p_student_id AND nullif(trim(room_number),'') IS NOT NULL) THEN
                                                                         RAISE EXCEPTION 'Student must have a room number before verification'; END IF;
                                                                          INSERT INTO public.hc_room_allocations(student_id,verified,verified_by,verified_at)
                                                                           VALUES(p_student_id,true,auth.uid(),now()) ON CONFLICT(student_id) DO UPDATE
                                                                            SET verified=true,verified_by=auth.uid(),verified_at=now(),updated_at=now();
                                                                            END $function$;

CREATE OR REPLACE FUNCTION public.hc_stage34_room_history()
 RETURNS TABLE(id uuid, full_name text, old_room text, requested_room text, reason text, status text, created_at timestamp with time zone, reviewed_at timestamp with time zone, reviewed_by_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
  IF NOT (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('room_change_approve'))) THEN
     RAISE EXCEPTION 'Room history permission required';
      END IF;
       RETURN QUERY
        SELECT r.id,d.full_name,r.old_room,r.requested_room,r.reason,r.status,r.created_at,r.reviewed_at,p.full_name
         FROM public.hc_room_change_requests r
          JOIN public.hc_student_directory d ON d.id=r.student_id
           LEFT JOIN public.profiles p ON p.id=r.reviewed_by
            ORDER BY r.created_at DESC LIMIT 500;
            END $function$;

CREATE OR REPLACE FUNCTION public.hc_stage43_link_parent(p_parent_email text, p_admission_number text, p_relationship text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
             DECLARE v_parent_id uuid; v_student_row_id uuid; v_directory_id uuid; v_relation text;
             BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
              IF NOT (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('parent_link_manage'))) THEN RAISE EXCEPTION 'Parent linking permission required'; END IF;
               IF length(trim(coalesce(p_parent_email,'')))<5 OR length(trim(coalesce(p_admission_number,'')))=0 THEN RAISE EXCEPTION 'Parent email and admission number required'; END IF;
                v_relation:=trim(coalesce(p_relationship,''));
                 IF length(v_relation)<2 OR length(v_relation)>60 THEN RAISE EXCEPTION 'Enter a valid relationship'; END IF;
                  SELECT u.id INTO v_parent_id FROM auth.users u JOIN public.profiles p ON p.id=u.id
                   WHERE lower(u.email)=lower(trim(p_parent_email)) AND p.role='parent';
                    IF v_parent_id IS NULL THEN RAISE EXCEPTION 'Approved parent account not found for this email'; END IF;
                     SELECT d.id INTO v_directory_id FROM public.hc_student_directory d WHERE d.admission_number=trim(p_admission_number);
                      IF v_directory_id IS NULL THEN RAISE EXCEPTION 'Student not found in directory'; END IF;
                       SELECT s.id INTO v_student_row_id FROM public.students s WHERE s.admission_number=trim(p_admission_number) ORDER BY s.created_at LIMIT 1;
                        IF v_student_row_id IS NULL THEN RAISE EXCEPTION 'Student account must be approved and linked first'; END IF;
                         IF EXISTS(SELECT 1 FROM public.guardian_links WHERE student_id=v_student_row_id AND guardian_user_id=v_parent_id) THEN
                           UPDATE public.guardian_links SET relationship=v_relation,verified=true WHERE student_id=v_student_row_id AND guardian_user_id=v_parent_id;
                            ELSE
                              INSERT INTO public.guardian_links(student_id,guardian_user_id,relationship,verified) VALUES(v_student_row_id,v_parent_id,v_relation,true);
                               END IF;
                                RETURN 'Verified parent linked to student';
                                END; $function$;

CREATE OR REPLACE FUNCTION public.hc_stage4_list_leaves()
 RETURNS TABLE(id uuid, full_name text, admission_number text, start_date date, end_date date, destination text, reason text, status text, created_at timestamp with time zone, departed_at timestamp with time zone, returned_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                                                                DECLARE role_name text;
                                                                                                BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                                                                                 role_name:=public.current_app_role();
                                                                                                  IF role_name NOT IN ('student','parent','principal','warden','admin') THEN RAISE EXCEPTION 'Not authorized'; END IF;
                                                                                                   RETURN QUERY SELECT l.id,d.full_name,d.admission_number,l.start_date,l.end_date,l.destination,l.reason,l.status,l.created_at,
                                                                                                    (SELECT m.recorded_at FROM public.hc_leave_movements m WHERE m.leave_id=l.id AND m.event_type='departure'),
                                                                                                     (SELECT m.recorded_at FROM public.hc_leave_movements m WHERE m.leave_id=l.id AND m.event_type='return')
                                                                                                      FROM public.hc_leave_requests l JOIN public.hc_student_directory d ON d.id=l.student_id
                                                                                                       WHERE (role_name='admin' OR role_name='principal' OR role_name='warden'
                                                                                                        OR (role_name='student' AND l.requested_by=auth.uid())
                                                                                                         OR (role_name='parent' AND EXISTS(SELECT 1 FROM public.guardian_links g JOIN public.students s ON s.id=g.student_id WHERE s.admission_number=d.admission_number AND g.guardian_user_id=auth.uid() AND g.verified=true)))
                                                                                                          ORDER BY l.created_at DESC LIMIT 500;
                                                                                                          END $function$;

CREATE OR REPLACE FUNCTION public.hc_stage4_record_movement(p_leave_id uuid, p_event text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
      DECLARE
        l public.hc_leave_requests%ROWTYPE;
          today_ist date;
          BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
            IF NOT (
                public.hc_is_admin()
                    OR public.current_app_role() = 'warden'
                      ) THEN
                          RAISE EXCEPTION 'Movement recording permission required';
                            END IF;

                              SELECT *
                                INTO l
                                  FROM public.hc_leave_requests
                                    WHERE id = p_leave_id
                                      FOR UPDATE;

                                        IF NOT FOUND OR l.status <> 'approved' THEN
                                            RAISE EXCEPTION 'Only approved leave can be used for movement';
                                              END IF;

                                                IF p_event NOT IN ('departure', 'return') THEN
                                                    RAISE EXCEPTION 'Invalid movement';
                                                      END IF;

                                                        today_ist := (now() AT TIME ZONE 'Asia/Kolkata')::date;

                                                          IF p_event = 'departure' THEN

                                                              IF today_ist < l.start_date
                                                                     OR today_ist > l.end_date THEN
                                                                           RAISE EXCEPTION
                                                                                   'Departure is allowed only during approved leave dates';
                                                                                       END IF;

                                                                                           IF EXISTS (
                                                                                                 SELECT 1
                                                                                                       FROM public.hc_leave_movements
                                                                                                             WHERE leave_id = p_leave_id
                                                                                                                 ) THEN
                                                                                                                       RAISE EXCEPTION 'Departure already recorded';
                                                                                                                           END IF;

                                                                                                                             ELSE

                                                                                                                                 IF NOT EXISTS (
                                                                                                                                       SELECT 1
                                                                                                                                             FROM public.hc_leave_movements
                                                                                                                                                   WHERE leave_id = p_leave_id
                                                                                                                                                           AND event_type = 'departure'
                                                                                                                                                               )
                                                                                                                                                                   OR EXISTS (
                                                                                                                                                                         SELECT 1
                                                                                                                                                                               FROM public.hc_leave_movements
                                                                                                                                                                                     WHERE leave_id = p_leave_id
                                                                                                                                                                                             AND event_type = 'return'
                                                                                                                                                                                                 ) THEN
                                                                                                                                                                                                       RAISE EXCEPTION
                                                                                                                                                                                                               'Departure required; return must not be repeated';
                                                                                                                                                                                                                   END IF;

                                                                                                                                                                                                                     END IF;

                                                                                                                                                                                                                       INSERT INTO public.hc_leave_movements (
                                                                                                                                                                                                                           leave_id,
                                                                                                                                                                                                                               event_type,
                                                                                                                                                                                                                                   recorded_by
                                                                                                                                                                                                                                     )
                                                                                                                                                                                                                                       VALUES (
                                                                                                                                                                                                                                           p_leave_id,
                                                                                                                                                                                                                                               p_event,
                                                                                                                                                                                                                                                   auth.uid()
                                                                                                                                                                                                                                                     );
                                                                                                                                                                                                                                                     END;
                                                                                                                                                                                                                                                     $function$;

CREATE OR REPLACE FUNCTION public.hc_stage4_review_final(p_leave_id uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                                                    DECLARE l public.hc_leave_requests%ROWTYPE;
                                                                                    BEGIN
 IF public.current_app_role() IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
                                                                                     IF NOT (public.hc_is_admin() OR public.current_app_role()='principal' OR (public.current_app_role()='warden' AND public.hc_has_permission('leave_final_approve'))) THEN RAISE EXCEPTION 'Final leave approval permission required'; END IF;
                                                                                      SELECT * INTO l FROM public.hc_leave_requests WHERE id=p_leave_id FOR UPDATE;
                                                                                       IF NOT FOUND OR l.status<>'pending_final' OR l.parent_by IS NULL THEN RAISE EXCEPTION 'Verified parent approval required before final decision'; END IF;
                                                                                        IF p_approve IS NULL THEN RAISE EXCEPTION 'Decision required'; END IF;
                                                                                         UPDATE public.hc_leave_requests SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected_final' END,final_by=auth.uid(),final_at=now() WHERE id=p_leave_id;
                                                                                         END $function$;


-- RC2 candidate: QR identity and limited shared attendance drafts.
-- All new tables are private; dedicated RPCs are the only authenticated entry points.
create table public.hc_v7_qr_credentials(
 directory_id uuid primary key references public.hc_student_directory(id),
 student_id uuid not null unique references public.students(id),
 user_id uuid not null unique references public.profiles(id),
 token uuid not null unique default gen_random_uuid(),
 enabled boolean not null default true, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now());
create table public.hc_v7_attendance_assignments(
 id uuid primary key default gen_random_uuid(), representative_id uuid not null references public.profiles(id),
 assigned_by uuid not null references public.profiles(id), permissions text[] not null,
 scope_type text not null check(scope_type in ('all','year','course','room','selected')),
 scope_values text[] not null default '{}', legacy boolean not null default false,
 starts_at timestamptz not null default now(), expires_at timestamptz not null, revoked_at timestamptz,
 check(expires_at>starts_at));
create index hc_v7_assignment_actor on public.hc_v7_attendance_assignments(representative_id,expires_at) where revoked_at is null;
create table public.hc_v7_attendance_draft(
 attendance_date date not null, student_id uuid not null references public.hc_student_directory(id),
 recorded_by uuid not null references public.profiles(id), recorded_at timestamptz not null default now(),
 method text not null check(method in ('qr','manual')), assignment_id uuid references public.hc_v7_attendance_assignments(id),
 primary key(attendance_date,student_id));
create table public.hc_v7_attendance_audit(
 id uuid primary key default gen_random_uuid(), event text not null, actor uuid, directory_id uuid,
 assignment_id uuid, details jsonb not null default '{}', occurred_at timestamptz not null default now());
create index hc_v7_scan_throttle on public.hc_v7_attendance_audit(actor,occurred_at) where event='qr_lookup';
alter table public.hc_v7_qr_credentials enable row level security;
alter table public.hc_v7_attendance_assignments enable row level security;
alter table public.hc_v7_attendance_draft enable row level security;
alter table public.hc_v7_attendance_audit enable row level security;
revoke all on public.hc_v7_qr_credentials,public.hc_v7_attendance_assignments,public.hc_v7_attendance_draft,public.hc_v7_attendance_audit from public,anon,authenticated;

-- Non-unique lookup indexes; bad or ambiguous links remain excluded.
create index if not exists hc_v7_student_admission_lookup on public.students(lower(btrim(admission_number)));
create index if not exists hc_v7_student_user_lookup on public.students(user_id);
create index if not exists hc_v7_directory_admission_lookup on public.hc_student_directory(lower(btrim(admission_number)));
-- Only a one-to-one, normalized admission mapping is accepted. Ambiguous records are excluded.
create function public.hc_v7_identity_map() returns table(directory_id uuid,student_id uuid,user_id uuid)
language sql stable security definer set search_path='' as $$
 select d.id,s.id,s.user_id from public.hc_student_directory d join public.students s
 on lower(btrim(d.admission_number))=lower(btrim(s.admission_number))
 join public.profiles p on p.id=s.user_id and p.role='student'
 where nullif(btrim(s.admission_number),'') is not null
 and not exists(select 1 from public.students z where lower(btrim(z.admission_number))=lower(btrim(s.admission_number)) and z.id<>s.id)
 and not exists(select 1 from public.students z where z.user_id=s.user_id and z.id<>s.id)
 and not exists(select 1 from public.hc_student_directory z where lower(btrim(z.admission_number))=lower(btrim(d.admission_number)) and z.id<>d.id)
 and exists(select 1 from public.hc_account_status a where a.user_id=s.user_id and a.status='active')
 and not exists(select 1 from public.hc_archived_accounts a where a.user_id=s.user_id)
 and public.hc_attendance_eligible(d.id)
$$;
create function public.hc_v7_provision_ids() returns void language plpgsql security definer set search_path='' as $$
begin
 with inserted as (
 insert into public.hc_v7_qr_credentials(directory_id,student_id,user_id)
 select m.directory_id,m.student_id,m.user_id from public.hc_v7_identity_map() m on conflict do nothing returning directory_id)
 insert into public.hc_v7_attendance_audit(event,actor,directory_id) select 'qr_created',auth.uid(),directory_id from inserted;
end $$;
select public.hc_v7_provision_ids();
create function public.hc_v7_identity_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin perform public.hc_v7_provision_ids(); return new; end $$;
create trigger hc_v7_identity_student after insert or update on public.students for each statement execute function public.hc_v7_identity_trigger();
create trigger hc_v7_identity_status after insert or update on public.hc_account_status for each statement execute function public.hc_v7_identity_trigger();
create function public.hc_v7_my_identity() returns table(directory_id uuid,full_name text,admission_number text,academic_year text,course text,room_number text,token uuid,enabled boolean)
language plpgsql security definer set search_path='' as $$
begin
 if public.current_app_role() is distinct from 'student' then raise exception 'Student account required'; end if;
 perform public.hc_v7_provision_ids();
 return query select d.id,d.full_name,d.admission_number,d.academic_year,d.course,d.room_number,q.token,q.enabled
 from public.hc_v7_qr_credentials q join public.hc_v7_identity_map() m on m.directory_id=q.directory_id and m.student_id=q.student_id and m.user_id=q.user_id
 join public.hc_student_directory d on d.id=q.directory_id where q.user_id=auth.uid();
end $$;
create function public.hc_v7_identity_admin(p_directory uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.hc_is_admin() then raise exception 'Master required'; end if;
 if p_action not in ('disable','regenerate') or p_action is null then raise exception 'Invalid action'; end if;
 perform public.hc_v7_provision_ids();
 update public.hc_v7_qr_credentials q set token=case when p_action='regenerate' then gen_random_uuid() else q.token end,
 enabled=p_action='regenerate',updated_at=now() where q.directory_id=p_directory
 and (p_action='disable' or exists(select 1 from public.hc_v7_identity_map() m where m.directory_id=q.directory_id and m.user_id=q.user_id and m.student_id=q.student_id));
 if not found then raise exception 'Identity not available'; end if;
 insert into public.hc_v7_attendance_audit(event,actor,directory_id) values('qr_'||p_action,auth.uid(),p_directory);
end $$;
create function public.hc_v7_identity_list() returns table(directory_id uuid,full_name text,admission_number text,enabled boolean,eligible boolean,updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin if not public.hc_is_admin() then raise exception 'Master required'; end if;
 return query select q.directory_id,d.full_name,d.admission_number,q.enabled,exists(select 1 from public.hc_v7_identity_map() m where m.directory_id=q.directory_id and m.user_id=q.user_id and m.student_id=q.student_id),q.updated_at
 from public.hc_v7_qr_credentials q join public.hc_student_directory d on d.id=q.directory_id order by d.full_name;
end $$;
create function public.hc_v7_attendance_staff() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.hc_is_admin() or (public.current_app_role()='warden' and public.hc_has_permission('attendance_manage')),false)
$$;
create function public.hc_v7_delegator() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.hc_is_admin() or (public.hc_v7_attendance_staff() and public.current_app_role()='warden' and public.hc_has_permission('attendance_delegate')),false)
$$;
create function public.hc_v7_assignment_match(p_scope text,p_values text[],p_directory uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.hc_student_directory d where d.id=p_directory and case p_scope
when 'all' then true when 'year' then d.academic_year=any(p_values) when 'course' then d.course=any(p_values)
when 'room' then d.room_number=any(p_values) when 'selected' then d.id::text=any(p_values) else false end)
$$;
create function public.hc_v7_assignment_for(p_directory uuid,p_permission text) returns uuid language sql stable security definer set search_path='' as $$
select a.id from public.hc_v7_attendance_assignments a where public.current_app_role()='student' and a.representative_id=auth.uid()
and exists(select 1 from public.hc_v7_identity_map() m where m.user_id=auth.uid())
and a.revoked_at is null and a.starts_at<=now() and a.expires_at>now() and p_permission=any(a.permissions)
and (p_directory is null or public.hc_v7_assignment_match(a.scope_type,a.scope_values,p_directory))
order by a.expires_at desc limit 1
$$;
create function public.hc_v7_capabilities() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('staff',public.hc_v7_attendance_staff(),'master',public.hc_is_admin(),'delegate',public.hc_v7_delegator(),
 'scan',public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(null,'scan') is not null,
 'manual',public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(null,'manual') is not null,
 'progress',public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(null,'progress') is not null,
 'assignments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'permissions',a.permissions,'scope_type',a.scope_type,'scope_values',a.scope_values,'expires_at',a.expires_at))
 from public.hc_v7_attendance_assignments a where public.current_app_role()='student' and a.representative_id=auth.uid() and a.revoked_at is null and a.expires_at>now() and a.starts_at<=now() and exists(select 1 from public.hc_v7_identity_map() m where m.user_id=auth.uid())),'[]'::jsonb))
$$;
create function public.hc_v7_delegate_candidates() returns table(directory_id uuid,user_id uuid,full_name text,admission_number text,academic_year text,course text,room_number text)
language plpgsql stable security definer set search_path='' as $$
begin if not public.hc_v7_delegator() then raise exception 'Delegation denied'; end if;
 return query select d.id,m.user_id,d.full_name,d.admission_number,d.academic_year,d.course,d.room_number from public.hc_v7_identity_map() m join public.hc_student_directory d on d.id=m.directory_id order by d.full_name;
end $$;
create function public.hc_v7_assignment_create(p_user uuid,p_permissions text[],p_scope text,p_values text[],p_minutes integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 if not public.hc_v7_delegator() then raise exception 'Delegation denied'; end if;
 if not exists(select 1 from public.hc_v7_identity_map() m where m.user_id=p_user) then raise exception 'Representative must be an active linked student'; end if;
 if p_permissions is null or cardinality(p_permissions)=0 or array_position(p_permissions,null) is not null or not(p_permissions <@ array['scan','confirm','manual','progress','search']::text[]) then raise exception 'Invalid delegated permissions'; end if;
 if p_scope is null or p_scope not in ('all','year','course','room','selected') or p_values is null or array_position(p_values,null) is not null or (p_scope<>'all' and cardinality(p_values)=0) then raise exception 'Invalid scope'; end if;
 if p_minutes is null or p_minutes<1 or p_minutes>(case when public.hc_is_admin() then 43200 else 1440 end) then raise exception 'Duration outside permitted range'; end if;
 if p_scope<>'all' and not exists(select 1 from public.hc_student_directory d where public.hc_v7_assignment_match(p_scope,p_values,d.id) and public.hc_attendance_eligible(d.id)) then raise exception 'Scope contains no eligible students'; end if;
 insert into public.hc_v7_attendance_assignments(representative_id,assigned_by,permissions,scope_type,scope_values,expires_at)
 values(p_user,auth.uid(),p_permissions,p_scope,p_values,now()+make_interval(mins=>p_minutes)) returning id into v;
 insert into public.hc_v7_attendance_audit(event,actor,assignment_id,details) values('assignment_created',auth.uid(),v,jsonb_build_object('scope',p_scope,'values',p_values,'permissions',p_permissions));
 insert into public.hc_notifications(user_id,title,body) values(p_user,'Attendance powers assigned','A temporary attendance assignment is available in your dashboard.');
 return v;
end $$;
create function public.hc_v7_assignment_revoke(p_assignment uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 if not public.hc_v7_delegator() then raise exception 'Delegation denied'; end if;
 update public.hc_v7_attendance_assignments a set revoked_at=now() where a.id=p_assignment and a.revoked_at is null and (public.hc_is_admin() or a.assigned_by=auth.uid()) returning a.representative_id into v;
 if not found then raise exception 'Assignment unavailable'; end if;
 insert into public.hc_v7_attendance_audit(event,actor,assignment_id) values('assignment_revoked',auth.uid(),p_assignment);
 insert into public.hc_notifications(user_id,title,body) values(v,'Attendance powers revoked','Your temporary attendance assignment has been revoked.');
end $$;
create function public.hc_v7_assignments_list() returns table(id uuid,full_name text,admission_number text,permissions text[],scope_type text,scope_values text[],assigned_by uuid,starts_at timestamptz,expires_at timestamptz,status text,confirmations bigint)
language plpgsql stable security definer set search_path='' as $$
begin if not public.hc_v7_delegator() then raise exception 'Delegation denied'; end if;
return query select a.id,s.full_name,s.admission_number,a.permissions,a.scope_type,a.scope_values,a.assigned_by,a.starts_at,a.expires_at,
 case when a.revoked_at is not null then 'revoked' when a.expires_at<=now() then 'expired' else 'active' end,(select count(*) from public.hc_v7_attendance_draft x where x.assignment_id=a.id)
from public.hc_v7_attendance_assignments a left join public.students s on s.user_id=a.representative_id
where public.hc_is_admin() or a.assigned_by=auth.uid() order by a.starts_at desc;
end $$;
create function public.hc_v7_qr_resolve(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; day date:=(now() at time zone 'Asia/Kolkata')::date; result jsonb;
begin
 if not (public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(null,'scan') is not null) then raise exception 'Scanning denied'; end if;
 perform pg_advisory_xact_lock(hashtext('hc_v7_qr_lookup'),hashtext(auth.uid()::text));
 if (select count(*) from public.hc_v7_attendance_audit a where a.actor=auth.uid() and a.event='qr_lookup' and a.occurred_at>now()-interval '1 minute')>=120 then return jsonb_build_object('status','rate_limited'); end if;
 insert into public.hc_v7_attendance_audit(event,actor) values('qr_lookup',auth.uid());
 if p_token is null or p_token !~* '^hc-id:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return jsonb_build_object('status','invalid'); end if;
 select q.directory_id into target from public.hc_v7_qr_credentials q join public.hc_v7_identity_map() m on m.directory_id=q.directory_id and m.user_id=q.user_id and m.student_id=q.student_id where q.token=substring(p_token from 7)::uuid and q.enabled;
 if target is null or not(public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(target,'scan') is not null) then return jsonb_build_object('status','unavailable'); end if;
 select jsonb_build_object('directory_id',d.id,'full_name',d.full_name,'admission_number',d.admission_number,'academic_year',d.academic_year,'room_number',d.room_number,'status',
 case when exists(select 1 from public.hc_attendance_sessions s where s.attendance_date=day) then 'finalized'
 when public.hc_stage41_is_on_leave(d.id,day) then 'on_leave' when exists(select 1 from public.hc_v7_attendance_draft x where x.attendance_date=day and x.student_id=d.id) then 'already_present' else 'eligible' end,
 'can_confirm',public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(target,'confirm') is not null) into result from public.hc_student_directory d where d.id=target;
 return result;
end $$;
create function public.hc_v7_confirm_present(p_directory uuid,p_token text default null) returns text language plpgsql security definer set search_path='' as $$
declare day date:=(now() at time zone 'Asia/Kolkata')::date; assignment uuid; method text:=case when p_token is null then 'manual' else 'qr' end; n integer;
begin
 perform pg_advisory_xact_lock(hashtext('hc_attendance_finalize'),(day-date '2000-01-01')::integer);
 if not public.hc_v7_attendance_staff() then
 select a.id into assignment from public.hc_v7_attendance_assignments a
 where a.representative_id=auth.uid() and public.current_app_role()='student' and exists(select 1 from public.hc_v7_identity_map() m where m.user_id=auth.uid())
 and a.revoked_at is null and a.starts_at<=now() and a.expires_at>now() and public.hc_v7_assignment_match(a.scope_type,a.scope_values,p_directory)
 and case when method='qr' then a.permissions @> array['scan','confirm']::text[] else 'manual'=any(a.permissions) end
 order by a.expires_at desc limit 1 for share;
 if assignment is null then raise exception 'Attendance scope or permission denied'; end if;
 end if;
 if exists(select 1 from public.hc_attendance_sessions s where s.attendance_date=day) then raise exception 'Attendance finalized'; end if;
 if not coalesce(public.hc_attendance_eligible(p_directory),false) then raise exception 'Student unavailable'; end if;
 if public.hc_stage41_is_on_leave(p_directory,day) then raise exception 'Approved leave protected'; end if;
 if method='qr' then
 if p_token !~* '^hc-id:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid QR'; end if;
 if not exists(select 1 from public.hc_v7_qr_credentials q join public.hc_v7_identity_map() m on m.directory_id=q.directory_id and m.user_id=q.user_id and m.student_id=q.student_id where q.directory_id=p_directory and q.enabled and q.token=substring(p_token from 7)::uuid) then raise exception 'Invalid or revoked identity'; end if;
 end if;
 insert into public.hc_v7_attendance_draft(attendance_date,student_id,recorded_by,method,assignment_id)
 values(day,p_directory,auth.uid(),method,assignment) on conflict do nothing;
 get diagnostics n=row_count;
 if n=0 then return 'already_present'; end if;
 insert into public.hc_v7_attendance_audit(event,actor,directory_id,assignment_id,details) values(method||'_present',auth.uid(),p_directory,assignment,jsonb_build_object('date',day));
 return 'present';
end $$;
create function public.hc_v7_register(p_date date default null) returns table(student_id uuid,full_name text,admission_number text,academic_year text,course text,room_number text,status text,method text,recorded_at timestamptz,recorded_by uuid)
language plpgsql stable security definer set search_path='' as $$
declare day date:=coalesce(p_date,(now() at time zone 'Asia/Kolkata')::date); staff boolean:=public.hc_v7_attendance_staff();
begin
 if not staff and (day<>(now() at time zone 'Asia/Kolkata')::date or (public.hc_v7_assignment_for(null,'progress') is null and public.hc_v7_assignment_for(null,'search') is null and public.hc_v7_assignment_for(null,'manual') is null)) then raise exception 'Register access denied'; end if;
 return query select d.id,d.full_name,d.admission_number,d.academic_year,d.course,d.room_number,
 case when official.student_id is not null then official.status when public.hc_stage41_is_on_leave(d.id,day) then 'on_leave' when x.student_id is not null then 'present' else 'unmarked' end,
 x.method,x.recorded_at,case when staff then x.recorded_by else null end
 from public.hc_student_directory d left join public.hc_v7_attendance_draft x on x.student_id=d.id and x.attendance_date=day
 left join public.hc_daily_attendance official on official.student_id=d.id and official.attendance_date=day
 where (public.hc_attendance_eligible(d.id) or (staff and official.student_id is not null)) and (staff or public.hc_v7_assignment_for(d.id,'progress') is not null or public.hc_v7_assignment_for(d.id,'search') is not null or public.hc_v7_assignment_for(d.id,'manual') is not null) order by d.full_name;
end $$;
-- Old representative RPCs must not bypass the new scoped system.
create or replace function public.hc_v7_rep_attendance() returns boolean language sql stable security definer set search_path='' as $$
select false $$;
create or replace function public.hc_v7_rep_register() returns table(student_id uuid,full_name text,admission_number text,status text,finalized boolean) language plpgsql stable security definer set search_path='' as $$
begin raise exception 'Use scoped attendance assignments'; end $$;
-- Master controls the warden delegation permission using the existing account-management RPC.
-- Existing 24h grant UI will be replaced with the scoped UI; legacy grants are imported only if active.
insert into public.hc_v7_attendance_assignments(representative_id,assigned_by,permissions,scope_type,scope_values,expires_at,legacy)
select distinct g.student_user_id,g.granted_by,array['scan','confirm','manual','progress','search']::text[],'all','{}'::text[],g.expires_at,true
from public.hc_representative_grants g join public.hc_v7_identity_map() m on m.user_id=g.student_user_id
where g.revoked_at is null and g.expires_at>now() and exists(select 1 from public.profiles p where p.id=g.granted_by and p.role='admin');
create or replace function public.hc_rep_set_24h(p_student_user_id uuid,p_enable boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 if not public.hc_is_admin() or p_enable is null then raise exception 'Master required'; end if;
 for v in select a.id from public.hc_v7_attendance_assignments a where a.representative_id=p_student_user_id and a.legacy and a.revoked_at is null and a.expires_at>now() loop
 perform public.hc_v7_assignment_revoke(v); end loop;
 if p_enable then
 v:=public.hc_v7_assignment_create(p_student_user_id,array['scan','confirm','manual','progress','search']::text[],'all','{}',1440);
 update public.hc_v7_attendance_assignments set legacy=true where id=v;
 end if;
 update public.hc_representative_grants set revoked_at=now() where student_user_id=p_student_user_id and revoked_at is null;
end $$;
create or replace function public.hc_rep_status(p_student_user_id uuid) returns table(active boolean,expires_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not(public.hc_is_admin() or auth.uid()=p_student_user_id and public.current_app_role()='student') then raise exception 'Unauthorized'; end if;
 return query select (a.revoked_at is null and a.expires_at>now()),a.expires_at from public.hc_v7_attendance_assignments a
 where a.representative_id=p_student_user_id and a.legacy order by (a.revoked_at is null and a.expires_at>now()) desc,a.expires_at desc limit 1;
end $$;
-- One reminder per demand and effective due date. Invoked only by scheduler/owner.
create table public.hc_v7_overdue_alerts(fee_id uuid references public.hc_v7_fees(id), effective_due date not null, created_at timestamptz not null default now(), primary key(fee_id,effective_due));
alter table public.hc_v7_overdue_alerts enable row level security;
revoke all on public.hc_v7_overdue_alerts from public,anon,authenticated;
create function public.hc_v7_overdue_check() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 with candidates as (
 select f.id,coalesce(f.extended_until,f.due_date) due from public.hc_v7_fees f
 join public.students s on s.id=f.student_id join public.profiles p on p.id=s.user_id and p.role='student'
 where coalesce(f.extended_until,f.due_date)<(now() at time zone 'Asia/Kolkata')::date
 and not exists(select 1 from public.hc_archived_accounts a where a.user_id=p.id)
 and exists(select 1 from public.hc_account_status a where a.user_id=p.id and a.status='active')
 and f.amount>(select coalesce(sum(x.amount),0) from public.hc_v7_payments x where x.fee_id=f.id)
 ), created as (
 insert into public.hc_v7_overdue_alerts(fee_id,effective_due) select id,due from candidates on conflict do nothing returning fee_id,effective_due)
 insert into public.hc_notifications(user_id,title,body,hc_v7_category)
 select s.user_id,'Emergency overdue fee','A hostel fee is overdue (due '||c.effective_due::text||'). Sign in to view your current outstanding amount and contact management.','fee'
 from created c join public.hc_v7_fees f on f.id=c.fee_id join public.students s on s.id=f.student_id;
 get diagnostics n=row_count; return n;
end $$;
-- Payment retries use a caller-generated idempotency key, validated under the fee lock.
alter table public.hc_v7_payments add column request_id uuid unique;
create function public.hc_v7_fee_pay_once(p_fee uuid,p_amount numeric,p_request uuid) returns void language plpgsql security definer set search_path='' as $$
declare total numeric; paid numeric;
begin
 if not public.hc_v7_fee_manager() then raise exception 'Master only'; end if;
 if p_request is null or p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<=0 or round(p_amount,2)<>p_amount then raise exception 'Invalid payment'; end if;
 select amount into total from public.hc_v7_fees where id=p_fee for update;
 if not found then raise exception 'Fee not found'; end if;
 if exists(select 1 from public.hc_v7_payments where request_id=p_request and fee_id=p_fee and amount=p_amount and recorded_by=auth.uid()) then return; end if;
 select coalesce(sum(amount),0) into paid from public.hc_v7_payments where fee_id=p_fee;
 if p_amount>total-paid then raise exception 'Payment exceeds outstanding balance'; end if;
 insert into public.hc_v7_payments(fee_id,amount,recorded_by,request_id) values(p_fee,p_amount,auth.uid(),p_request);
end $$;
revoke execute on function public.hc_v7_fee_pay(uuid,numeric) from public,anon,authenticated;
-- Only explicit public RPCs are executable. Internal routines stay private.
revoke execute on function public.hc_v7_identity_map(),public.hc_v7_provision_ids(),public.hc_v7_identity_trigger(),public.hc_v7_attendance_staff(),public.hc_v7_delegator(),public.hc_v7_assignment_match(text,text[],uuid),public.hc_v7_assignment_for(uuid,text),public.hc_v7_overdue_check() from public,anon,authenticated;
revoke execute on function public.hc_v7_my_identity(),public.hc_v7_identity_admin(uuid,text),public.hc_v7_identity_list(),public.hc_v7_capabilities(),public.hc_v7_delegate_candidates(),public.hc_v7_assignment_create(uuid,text[],text,text[],integer),public.hc_v7_assignment_revoke(uuid),public.hc_v7_assignments_list(),public.hc_v7_qr_resolve(text),public.hc_v7_confirm_present(uuid,text),public.hc_v7_register(date),public.hc_v7_fee_pay_once(uuid,numeric,uuid) from public,anon;
grant execute on function public.hc_v7_my_identity(),public.hc_v7_identity_admin(uuid,text),public.hc_v7_identity_list(),public.hc_v7_capabilities(),public.hc_v7_delegate_candidates(),public.hc_v7_assignment_create(uuid,text[],text,text[],integer),public.hc_v7_assignment_revoke(uuid),public.hc_v7_assignments_list(),public.hc_v7_qr_resolve(text),public.hc_v7_confirm_present(uuid,text),public.hc_v7_register(date),public.hc_v7_fee_pay_once(uuid,numeric,uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.hc_stage32_finalize(p_date date, p_present_ids jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                        DECLARE n integer;
                                        BEGIN
                                         IF NOT coalesce(public.hc_actor_not_archived() AND (public.hc_is_admin() OR (public.current_app_role()='warden' AND public.hc_has_permission('attendance_manage'))),false) THEN
                                           RAISE EXCEPTION 'Attendance finalization denied';
                                            END IF;
                                             IF p_date IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
                                               RAISE EXCEPTION 'Only today can be finalized';
                                                END IF;
                                                 IF jsonb_typeof(p_present_ids) IS DISTINCT FROM 'array' THEN
                                                   RAISE EXCEPTION 'Invalid present student list';
                                                    END IF;
                                                     IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_present_ids) v WHERE jsonb_typeof(v)<>'string' OR
                                                        (v #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
                                                          RAISE EXCEPTION 'Invalid student ID';
                                                           END IF;
                                                            PERFORM pg_advisory_xact_lock(hashtext('hc_attendance_finalize'),(p_date-date '2000-01-01')::integer);
                                                             IF EXISTS (SELECT 1 FROM public.hc_attendance_sessions WHERE attendance_date=p_date) THEN
                                                               RAISE EXCEPTION 'Attendance already finalized; use authorized correction';
                                                                END IF;
                                                                 IF (SELECT count(*) FROM jsonb_array_elements_text(p_present_ids)) <>
                                                                     (SELECT count(DISTINCT v) FROM jsonb_array_elements_text(p_present_ids) v) THEN
                                                                       RAISE EXCEPTION 'Duplicate student IDs';
                                                                        END IF;
                                                                         IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_present_ids) v
                                                                             WHERE NOT public.hc_attendance_eligible(v::uuid)) THEN
                                                                               RAISE EXCEPTION 'Blocked, pending, or unknown student in attendance list';
                                                                                END IF;
                                                                                 IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_present_ids) v
                                                                                     WHERE public.hc_stage41_is_on_leave(v::uuid,p_date)) THEN
                                                                                       RAISE EXCEPTION 'On Leave student cannot be marked Present';
                                                                                        END IF;
                                                                                         SELECT count(*) INTO n FROM public.hc_student_directory d WHERE public.hc_attendance_eligible(d.id);
                                                                                          IF n=0 THEN RAISE EXCEPTION 'No eligible students; cannot finalize'; END IF;
                                                                                           INSERT INTO public.hc_daily_attendance(student_id,attendance_date,status,marked_by)
                                                                                            SELECT d.id,p_date,
                                                                                              CASE WHEN public.hc_stage41_is_on_leave(d.id,p_date) THEN 'on_leave'
                                                                                                     WHEN d.id::text IN (SELECT v FROM jsonb_array_elements_text(p_present_ids) v) OR EXISTS (SELECT 1 FROM public.hc_v7_attendance_draft x WHERE x.student_id=d.id AND x.attendance_date=p_date) THEN 'present'
                                                                                                            ELSE 'absent' END,coalesce((SELECT x.recorded_by FROM public.hc_v7_attendance_draft x WHERE x.student_id=d.id AND x.attendance_date=p_date AND NOT public.hc_stage41_is_on_leave(d.id,p_date)),auth.uid())
                                                                                                             FROM public.hc_student_directory d
                                                                                                              WHERE public.hc_attendance_eligible(d.id)
                                                                                                               ON CONFLICT(student_id,attendance_date) DO UPDATE
                                                                                                                SET status=excluded.status,marked_by=excluded.marked_by,updated_at=now();
                                                                                                                 INSERT INTO public.hc_attendance_sessions(attendance_date,finalized_by,student_count)
                                                                                                                  VALUES(p_date,auth.uid(),n);
                                                                                                                   INSERT INTO public.hc_v7_attendance_audit(event,actor,details) VALUES('finalized',auth.uid(),jsonb_build_object('date',p_date,'student_count',n)); RETURN n;
                                                                                                                   END $function$;


create table public.hc_v7_fee_audit(id uuid primary key default gen_random_uuid(),fee_id uuid not null references public.hc_v7_fees(id),actor uuid,event text not null,details jsonb not null,created_at timestamptz not null default now());
alter table public.hc_v7_fee_audit enable row level security;
revoke all on public.hc_v7_fee_audit from public,anon,authenticated;
create function public.hc_v7_fee_audit_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='hc_v7_fees' then
 insert into public.hc_v7_fee_audit(fee_id,actor,event,details) values(new.id,auth.uid(),lower(tg_op),jsonb_build_object('label',new.label,'amount',new.amount,'due_date',new.due_date,'extended_until',new.extended_until));
 else insert into public.hc_v7_fee_audit(fee_id,actor,event,details) values(new.fee_id,new.recorded_by,'payment',jsonb_build_object('payment_id',new.id,'amount',new.amount)); end if; return new;
end $$;
create trigger hc_v7_fee_audit_demand after insert or update on public.hc_v7_fees for each row execute function public.hc_v7_fee_audit_event();
create trigger hc_v7_fee_audit_payment after insert on public.hc_v7_payments for each row execute function public.hc_v7_fee_audit_event();
create function public.hc_v7_fee_group(p_students uuid[],p_label text,p_amount numeric,p_due date) returns integer language plpgsql security definer set search_path='' as $$
declare sid uuid; n integer:=0;
begin
 if not public.hc_v7_fee_manager() or p_students is null or cardinality(p_students)=0 or cardinality(p_students)>1000 or array_position(p_students,null) is not null then raise exception 'Valid group required'; end if;
 for sid in select distinct x from unnest(p_students) x loop perform public.hc_v7_fee_create(sid,p_label,p_amount,p_due); n:=n+1; end loop;
 return n;
end $$;
alter table public.hc_v7_reminder_log add column confirmed_at timestamptz,add column confirmed_by uuid;
create function public.hc_v7_reminder_confirm(p_fee uuid,p_recipient uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.hc_v7_fee_manager() then raise exception 'Master required'; end if;
 update public.hc_v7_reminder_log set confirmed_at=now(),confirmed_by=auth.uid()
 where id=(select id from public.hc_v7_reminder_log where fee_id=p_fee and recipient_id=p_recipient and prepared_by=auth.uid() and confirmed_at is null order by prepared_at desc limit 1);
 if not found then raise exception 'No prepared reminder to confirm'; end if;
end $$;
create function public.hc_v7_reminder_confirmations() returns table(fee_id uuid,recipient_id uuid,confirmed_at timestamptz)
language sql stable security definer set search_path='' as $$ select r.fee_id,r.recipient_id,r.confirmed_at from public.hc_v7_reminder_log r where public.hc_v7_fee_manager() and r.confirmed_at is not null order by r.confirmed_at desc limit 500 $$;
revoke execute on function public.hc_v7_fee_audit_event() from public,anon,authenticated;
revoke execute on function public.hc_v7_fee_group(uuid[],text,numeric,date),public.hc_v7_reminder_confirm(uuid,uuid),public.hc_v7_reminder_confirmations() from public,anon;
grant execute on function public.hc_v7_fee_group(uuid[],text,numeric,date),public.hc_v7_reminder_confirm(uuid,uuid),public.hc_v7_reminder_confirmations() to authenticated;



-- Included attendance update
-- Targeted authenticated lookup, same eligibility/role/scope checks; no grants broadened.

create or replace function public.hc_v7_identity_for_user(p_user uuid) returns table(directory_id uuid,student_id uuid,user_id uuid)
language sql stable security definer set search_path='' as $$
 select d.id,s.id,s.user_id from public.hc_student_directory d join public.students s
 on lower(btrim(d.admission_number))=lower(btrim(s.admission_number))
 join public.profiles p on p.id=s.user_id and p.role='student'
 where s.user_id=p_user and nullif(btrim(s.admission_number),'') is not null
 and not exists(select 1 from public.students z where lower(btrim(z.admission_number))=lower(btrim(s.admission_number)) and z.id<>s.id)
 and not exists(select 1 from public.students z where z.user_id=s.user_id and z.id<>s.id)
 and not exists(select 1 from public.hc_student_directory z where lower(btrim(z.admission_number))=lower(btrim(d.admission_number)) and z.id<>d.id)
 and exists(select 1 from public.hc_account_status a where a.user_id=s.user_id and a.status='active')
 and not exists(select 1 from public.hc_archived_accounts a where a.user_id=s.user_id)
 and public.hc_attendance_eligible(d.id)
$$;

create or replace function public.hc_v7_assignment_for(p_directory uuid,p_permission text) returns uuid language sql stable security definer set search_path='' as $$
select a.id from public.hc_v7_attendance_assignments a where public.current_app_role()='student' and a.representative_id=auth.uid()
and exists(select 1 from public.hc_v7_identity_for_user(auth.uid()) m)
and a.revoked_at is null and a.starts_at<=now() and a.expires_at>now() and p_permission=any(a.permissions)
and (p_directory is null or public.hc_v7_assignment_match(a.scope_type,a.scope_values,p_directory))
order by a.expires_at desc limit 1
$$;

create or replace function public.hc_v7_my_identity() returns table(directory_id uuid,full_name text,admission_number text,academic_year text,course text,room_number text,token uuid,enabled boolean)
language plpgsql security definer set search_path='' as $$
begin
 if public.current_app_role() is distinct from 'student' then raise exception 'Student account required'; end if;
 with inserted as (
 insert into public.hc_v7_qr_credentials(directory_id,student_id,user_id)
 select m.directory_id,m.student_id,m.user_id from public.hc_v7_identity_for_user(auth.uid()) m on conflict do nothing returning hc_v7_qr_credentials.directory_id)
 insert into public.hc_v7_attendance_audit(event,actor,directory_id) select 'qr_created',auth.uid(),inserted.directory_id from inserted;
 return query select d.id,d.full_name,d.admission_number,d.academic_year,d.course,d.room_number,q.token,q.enabled
 from public.hc_v7_qr_credentials q join public.hc_v7_identity_for_user(auth.uid()) m on m.directory_id=q.directory_id and m.student_id=q.student_id and m.user_id=q.user_id
 join public.hc_student_directory d on d.id=q.directory_id where q.user_id=auth.uid();
end $$;

create or replace function public.hc_v7_capabilities() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare staff boolean:=public.hc_v7_attendance_staff(); master boolean:=public.hc_is_admin(); delegate boolean:=public.hc_v7_delegator();
 assignments jsonb:='[]'::jsonb; can_scan boolean:=false; can_manual boolean:=false; can_progress boolean:=false; can_search boolean:=false;
begin
 if public.current_app_role()='student' and exists(select 1 from public.hc_v7_identity_for_user(auth.uid())) then
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'permissions',a.permissions,'scope_type',a.scope_type,'scope_values',a.scope_values,'expires_at',a.expires_at)),'[]'::jsonb),
   coalesce(bool_or('scan'=any(a.permissions)),false),coalesce(bool_or('manual'=any(a.permissions)),false),coalesce(bool_or('progress'=any(a.permissions)),false),coalesce(bool_or('search'=any(a.permissions)),false)
  into assignments,can_scan,can_manual,can_progress,can_search
  from public.hc_v7_attendance_assignments a where a.representative_id=auth.uid() and a.revoked_at is null and a.starts_at<=now() and a.expires_at>now();
 end if;
 return jsonb_build_object('staff',staff,'master',master,'delegate',delegate,'scan',staff or can_scan,'manual',staff or can_manual,'progress',staff or can_progress,'search',staff or can_search,'assignments',assignments);
end $$;

create or replace function public.hc_v7_qr_resolve(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; day date:=(now() at time zone 'Asia/Kolkata')::date; result jsonb;
begin
 if not (public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(null,'scan') is not null) then raise exception 'Scanning denied'; end if;
 perform pg_advisory_xact_lock(hashtext('hc_v7_qr_lookup'),hashtext(auth.uid()::text));
 if (select count(*) from public.hc_v7_attendance_audit a where a.actor=auth.uid() and a.event='qr_lookup' and a.occurred_at>now()-interval '1 minute')>=120 then return jsonb_build_object('status','rate_limited'); end if;
 insert into public.hc_v7_attendance_audit(event,actor) values('qr_lookup',auth.uid());
 if p_token is null or p_token !~* '^hc-id:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return jsonb_build_object('status','invalid'); end if;
 select q.directory_id into target from public.hc_v7_qr_credentials q join lateral public.hc_v7_identity_for_user(q.user_id) m on m.directory_id=q.directory_id and m.user_id=q.user_id and m.student_id=q.student_id where q.token=substring(p_token from 7)::uuid and q.enabled;
 if target is null or not(public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(target,'scan') is not null) then return jsonb_build_object('status','unavailable'); end if;
 select jsonb_build_object('directory_id',d.id,'full_name',d.full_name,'admission_number',d.admission_number,'academic_year',d.academic_year,'room_number',d.room_number,'status',
 case when exists(select 1 from public.hc_attendance_sessions s where s.attendance_date=day) then 'finalized'
 when public.hc_stage41_is_on_leave(d.id,day) then 'on_leave' when exists(select 1 from public.hc_v7_attendance_draft x where x.attendance_date=day and x.student_id=d.id) then 'already_present' else 'eligible' end,
 'can_confirm',public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(target,'confirm') is not null) into result from public.hc_student_directory d where d.id=target;
 return result;
end $$;

create or replace function public.hc_v7_confirm_present(p_directory uuid,p_token text default null) returns text language plpgsql security definer set search_path='' as $$
declare day date:=(now() at time zone 'Asia/Kolkata')::date; assignment uuid; method text:=case when p_token is null then 'manual' else 'qr' end; n integer;
begin
 perform pg_advisory_xact_lock(hashtext('hc_attendance_finalize'),(day-date '2000-01-01')::integer);
 if not public.hc_v7_attendance_staff() then
 select a.id into assignment from public.hc_v7_attendance_assignments a
 where a.representative_id=auth.uid() and public.current_app_role()='student' and exists(select 1 from public.hc_v7_identity_for_user(auth.uid()) m)
 and a.revoked_at is null and a.starts_at<=now() and a.expires_at>now() and public.hc_v7_assignment_match(a.scope_type,a.scope_values,p_directory)
 and case when method='qr' then a.permissions @> array['scan','confirm']::text[] else 'manual'=any(a.permissions) end
 order by a.expires_at desc limit 1 for share;
 if assignment is null then raise exception 'Attendance scope or permission denied'; end if;
 end if;
 if exists(select 1 from public.hc_attendance_sessions s where s.attendance_date=day) then raise exception 'Attendance finalized'; end if;
 if not coalesce(public.hc_attendance_eligible(p_directory),false) then raise exception 'Student unavailable'; end if;
 if public.hc_stage41_is_on_leave(p_directory,day) then raise exception 'Approved leave protected'; end if;
 if method='qr' then
 if p_token !~* '^hc-id:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid QR'; end if;
 if not exists(select 1 from public.hc_v7_qr_credentials q join lateral public.hc_v7_identity_for_user(q.user_id) m on m.directory_id=q.directory_id and m.user_id=q.user_id and m.student_id=q.student_id where q.directory_id=p_directory and q.enabled and q.token=substring(p_token from 7)::uuid) then raise exception 'Invalid or revoked identity'; end if;
 end if;
 insert into public.hc_v7_attendance_draft(attendance_date,student_id,recorded_by,method,assignment_id)
 values(day,p_directory,auth.uid(),method,assignment) on conflict do nothing;
 get diagnostics n=row_count;
 if n=0 then return 'already_present'; end if;
 insert into public.hc_v7_attendance_audit(event,actor,directory_id,assignment_id,details) values(method||'_present',auth.uid(),p_directory,assignment,jsonb_build_object('date',day));
 return 'present';
end $$;
REVOKE ALL ON FUNCTION public.hc_v7_identity_for_user(uuid) FROM public,anon,authenticated;
-- Worker access is explicit. Legacy incomplete accounts can also have role worker.
create table public.hc_v7_worker_access(
 worker_id uuid primary key references public.profiles(id), enabled boolean not null,
 decided_by uuid not null, decided_at timestamptz not null default now()
);
create table public.hc_v7_duties(
 id uuid primary key default gen_random_uuid(), worker_id uuid not null references public.profiles(id),
 title text not null check(length(btrim(title)) between 1 and 150), location text not null check(length(btrim(location)) between 1 and 100),
 due_at timestamptz not null, created_by uuid not null, created_at timestamptz not null default now(),
 state text not null default 'Assigned' check(state in ('Assigned','In progress','Completed','Cancelled')),
 changed_at timestamptz not null default now(), changed_by uuid
);
create index hc_v7_duty_due on public.hc_v7_duties(worker_id,due_at);
alter table public.hc_v7_worker_access enable row level security;
alter table public.hc_v7_duties enable row level security;
revoke all on public.hc_v7_worker_access,public.hc_v7_duties from public,anon,authenticated;

create function public.hc_v7_duty_active(u uuid,r text) returns boolean language sql stable security definer set search_path='' as $$
select exists(select from public.profiles p join public.hc_account_status a on a.user_id=p.id and a.status='active'
 where p.id=u and p.role::text=r and not exists(select from public.hc_archived_accounts x where x.user_id=u))
$$;
create function public.hc_v7_worker_ok(u uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.hc_v7_duty_active(u,'worker')
 and not exists(select from public.registration_requests r where r.user_id=u and (r.hc_archived is true or r.status::text is distinct from 'approved' or r.requested_role::text is distinct from 'worker'))
 and coalesce((select enabled from public.hc_v7_worker_access where worker_id=u),
 exists(select from public.registration_requests r where r.user_id=u and r.status::text='approved' and r.requested_role::text='worker' and r.hc_archived is not true))
$$;
create function public.hc_v7_my_worker_access() returns boolean language sql stable security definer set search_path='' as $$
 select public.hc_v7_worker_ok(auth.uid())
$$;
create function public.hc_v7_worker_roster() returns table(worker_id uuid,worker_name text,enabled boolean) language sql stable security definer set search_path='' as $$
 select p.id,p.full_name::text,public.hc_v7_worker_ok(p.id) from public.profiles p
 where public.hc_v7_duty_active(auth.uid(),'admin') and public.hc_v7_duty_active(p.id,'worker')
 and not exists(select from public.registration_requests r where r.user_id=p.id and (r.hc_archived is true or r.status::text is distinct from 'approved' or r.requested_role::text is distinct from 'worker'))
 order by p.full_name
$$;
create function public.hc_v7_worker_set(p_worker uuid,p_enabled boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.hc_v7_duty_active(auth.uid(),'admin') or (p_enabled and not exists(select from public.hc_v7_worker_roster() where worker_id=p_worker)) then raise exception 'Worker access denied'; end if;
 insert into public.hc_v7_worker_access values(p_worker,p_enabled,auth.uid(),now())
 on conflict(worker_id) do update set enabled=excluded.enabled,decided_by=auth.uid(),decided_at=now();
end $$;
create function public.hc_v7_duty_assign(p_worker uuid,p_title text,p_location text,p_due timestamptz) returns uuid language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
 if not public.hc_v7_duty_active(auth.uid(),'admin') or not public.hc_v7_worker_ok(p_worker) then raise exception 'Assignment denied'; end if;
 if not isfinite(p_due) or p_due<=now() then raise exception 'Select a future deadline'; end if;
 insert into public.hc_v7_duties(worker_id,title,location,due_at,created_by) values(p_worker,btrim(p_title),btrim(p_location),p_due,auth.uid()) returning id into k;
 insert into public.hc_notifications(user_id,title,body) values(p_worker,'New hostel duty',p_title||' · '||p_location);
 return k;
end $$;
create function public.hc_v7_duty_list() returns table(id uuid,worker_id uuid,worker_name text,title text,location text,due_at timestamptz,state text) language sql stable security definer set search_path='' as $$
 select d.id,d.worker_id,p.full_name::text,d.title,d.location,d.due_at,d.state from public.hc_v7_duties d join public.profiles p on d.worker_id=p.id
 where public.hc_v7_duty_active(auth.uid(),'admin') or (d.worker_id=auth.uid() and public.hc_v7_worker_ok(auth.uid()))
 order by d.state in ('Completed','Cancelled'),d.due_at
$$;
create function public.hc_v7_duty_update(p_id uuid,p_state text) returns void language plpgsql security definer set search_path='' as $$
declare d public.hc_v7_duties;
begin
 update public.hc_v7_duties set state=p_state,changed_at=now(),changed_by=auth.uid()
 where id=p_id and state in ('Assigned','In progress') and (
 (public.hc_v7_duty_active(auth.uid(),'admin') and p_state='Cancelled') or
 (worker_id=auth.uid() and public.hc_v7_worker_ok(auth.uid()) and ((state='Assigned' and p_state='In progress') or (state='In progress' and p_state='Completed'))))
 returning * into d;
 if not found then raise exception 'Access denied or task already changed'; end if;
 insert into public.hc_notifications(user_id,title,body) values(case when p_state='Cancelled' then d.worker_id else d.created_by end,'Duty · '||p_state,d.title||' · '||d.location);
end $$;
revoke all on function public.hc_v7_duty_active(uuid,text),public.hc_v7_worker_ok(uuid) from public,anon,authenticated;
revoke all on function public.hc_v7_my_worker_access(),public.hc_v7_worker_roster(),public.hc_v7_worker_set(uuid,boolean),public.hc_v7_duty_assign(uuid,text,text,timestamptz),public.hc_v7_duty_list(),public.hc_v7_duty_update(uuid,text) from public,anon,authenticated;
grant execute on function public.hc_v7_my_worker_access(),public.hc_v7_worker_roster(),public.hc_v7_worker_set(uuid,boolean),public.hc_v7_duty_assign(uuid,text,text,timestamptz),public.hc_v7_duty_list(),public.hc_v7_duty_update(uuid,text) to authenticated;

create table public.hc_v7_wa_queue(
 id uuid primary key default gen_random_uuid(), sender uuid not null, recipient uuid not null,
 kind text not null check(kind in ('pending','overdue','announcement')), fee_ids uuid[] not null,
 prepared_at timestamptz not null default now(), confirmed_at timestamptz
);
create index hc_v7_wa_history on public.hc_v7_wa_queue(recipient,kind,confirmed_at);
alter table public.hc_v7_wa_queue enable row level security;
revoke all on public.hc_v7_wa_queue from public,anon,authenticated;
create function public.hc_v7_wa_targets(p_kind text,p_user uuid default null)
returns table(recipient uuid,display_name text,audience text,phone text,fees jsonb,last_sent timestamptz)
language sql stable security definer set search_path='' as $$
with people as materialized (
select p.id,p.full_name::text as nm,p.role::text as audience,v.phone
from public.profiles p join public.hc_v7_verified_contacts v on v.user_id=p.id and v.phone=p.phone
where public.hc_v7_duty_active(auth.uid(),'admin') and (p_user is null or p.id=p_user)
and public.hc_v7_duty_active(p.id,p.role::text)
and (p.role in ('student','parent') or (p_kind='announcement' and (p.role in ('principal','warden') or public.hc_v7_worker_ok(p.id))))
and (p.role<>'parent' or exists(select 1 from public.guardian_links g where g.guardian_user_id=p.id and g.verified is true))
and not exists(select 1 from public.hc_v7_verified_contacts z where z.phone=v.phone and z.user_id<>p.id)
), charges as materialized (
select f.id,f.student_id,s.user_id,jsonb_build_object('id',f.id,'student',f.student_name,'label',f.label,'balance',f.amount-f.paid,'due',coalesce(f.extended_until,f.due_date),'status',f.status) as item
from public.hc_v7_fee_list() f join public.students s on s.id=f.student_id
where p_kind in ('pending','overdue') and f.amount>f.paid and (p_kind='pending' or f.status='overdue')
and public.hc_v7_duty_active(s.user_id,'student')
)
select p.id,p.nm,p.audience,p.phone,coalesce(x.items,'[]'::jsonb),
(select max(q.confirmed_at) from public.hc_v7_wa_queue q where q.recipient=p.id and q.kind=p_kind)
from people p cross join lateral (
select jsonb_agg(c.item order by c.id) items from charges c
where (p.audience='student' and c.user_id=p.id) or (p.audience='parent' and exists(select 1 from public.guardian_links g where g.student_id=c.student_id and g.guardian_user_id=p.id and g.verified is true))
) x where p_kind='announcement' or x.items is not null order by p.nm,p.id
$$;
create function public.hc_v7_wa_prepare(p_kind text,p_user uuid,p_phone text,p_fees jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
 if p_user is null or not exists(select from public.hc_v7_wa_targets(p_kind,p_user) t where t.phone=p_phone and t.fees=p_fees) then raise exception 'Recipient or fees changed. Reload the queue.'; end if;
 insert into public.hc_v7_wa_queue(sender,recipient,kind,fee_ids)
 values(auth.uid(),p_user,p_kind,array(select (e->>'id')::uuid from jsonb_array_elements(p_fees) e)) returning id into k;
 return k;
end $$;
create function public.hc_v7_wa_sent(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.hc_v7_wa_queue set confirmed_at=now() where id=p_id and sender=auth.uid() and confirmed_at is null and public.hc_v7_duty_active(auth.uid(),'admin');
 if not found then raise exception 'Unknown or previously confirmed message'; end if;
end $$;
revoke all on function public.hc_v7_wa_targets(text,uuid),public.hc_v7_wa_prepare(text,uuid,text,jsonb),public.hc_v7_wa_sent(uuid) from public,anon,authenticated;
grant execute on function public.hc_v7_wa_targets(text,uuid),public.hc_v7_wa_prepare(text,uuid,text,jsonb),public.hc_v7_wa_sent(uuid) to authenticated;

-- Private broadcasts. Existing hc53_enqueue trigger queues one job per inbox record.
create table public.hc_v7_broadcasts(
 request_id uuid primary key, actor uuid not null, kind text not null,
 created_at timestamptz not null default now(), result jsonb
);
alter table public.hc_v7_broadcasts enable row level security;
revoke all on public.hc_v7_broadcasts from public,anon,authenticated;

create function public.hc_v7_bulk_targets(p_kind text) returns jsonb
language sql stable security definer set search_path='' as $$
with eligible as materialized (
 select s.id,s.user_id,s.full_name,s.admission_number
 from public.students s
 where public.hc_v7_duty_active(auth.uid(),'admin') and public.hc_v7_duty_active(s.user_id,'student')
 and p_kind in ('pending','announcement')
), balances as materialized (
 select f.student_id,sum(f.amount-f.paid) as balance,min(coalesce(f.extended_until,f.due_date)) as due
 from public.hc_v7_fee_list() f where p_kind='pending' and f.amount>f.paid group by f.student_id
), members as materialized (
 select s.*,b.balance,b.due from eligible s left join balances b on b.student_id=s.id
 where p_kind='announcement' or b.balance>0
), people as (
 select user_id as uid,id from members
 union
 select g.guardian_user_id,m.id from members m join public.guardian_links g on g.student_id=m.id and g.verified is true
 where public.hc_v7_duty_active(g.guardian_user_id,'parent')
), recipients as (
 select p.id,p.full_name as name,p.role::text as role,
 string_agg(m.full_name||' ('||coalesce(m.admission_number,'—')||')',', ' order by m.id) as students,
 sum(m.balance) as balance,min(m.due) as due
 from people x join public.profiles p on p.id=x.uid join members m on m.id=x.id
 group by p.id,p.full_name,p.role
)
select coalesce(jsonb_agg(to_jsonb(r) order by r.role desc,r.name,r.id),'[]'::jsonb) from recipients r
$$;

create function public.hc_v7_bulk_send(p_request uuid,p_kind text,p_ids uuid[],p_title text,p_body text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare jobs uuid[]; queued integer:=0; result_data jsonb; n int;
begin
 if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Master only';end if;
 if p_kind is null or p_kind not in ('pending','announcement') or p_request is null or coalesce(cardinality(p_ids),0) not between 1 and 5000 or array_position(p_ids,null) is not null then raise exception 'Select 1–5000 recipients';end if;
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
 insert into public.hc_notifications(user_id,title,body,hc_v7_category)
 select id,case when p_kind='pending' then 'Pending hostel fees' else btrim(p_title) end,
 case when p_kind='pending' then students||E'\nOutstanding: ₹'||round(balance,2)::text||E'\nEarliest due date: '||to_char(due,'DD Mon YYYY')||E'\nOpen Hostel Fees for details. Please clear the balance.' else btrim(p_body) end,
 'direct_broadcast' from targets returning id
 ) select coalesce(array_agg(id),'{}'::uuid[]) into jobs from sent;
 if cardinality(jobs)>0 and to_regclass('public.hc53_push_queue') is not null then
 execute 'insert into public.hc53_push_queue(notification_id) select unnest($1) on conflict(notification_id) do nothing' using jobs;
 execute 'select count(*) from public.hc53_push_queue where notification_id=any($1)' into queued using jobs;
 end if;
 result_data:=jsonb_build_object('inboxes',cardinality(jobs),'queued',queued,'skipped',n-cardinality(jobs));
 update public.hc_v7_broadcasts set result=result_data where request_id=p_request;
 return result_data;
end $$;
revoke all on function public.hc_v7_bulk_targets(text),public.hc_v7_bulk_send(uuid,text,uuid[],text,text) from public,anon,authenticated;
grant execute on function public.hc_v7_bulk_targets(text),public.hc_v7_bulk_send(uuid,text,uuid[],text,text) to authenticated;

DO $schedule$
BEGIN
 if exists(select from pg_extension where extname='pg_cron') then
 perform cron.schedule('hc-v7-overdue','5 * * * *','select public.hc_v7_overdue_check()');
 end if;
END $schedule$;
COMMIT;





