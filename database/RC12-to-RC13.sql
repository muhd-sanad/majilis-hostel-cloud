-- Majilis Hostel Cloud RC13. Requires installed RC12. No data reset.
BEGIN;
set local lock_timeout='6s';
do $$ begin
if to_regprocedure('public.hc_v7_wa_targets(text,uuid)') is null or to_regprocedure('public.hc_v7_bulk_targets(text)') is null then raise exception 'Install RC12 first';end if;
end $$;
do $$ begin
if position('hc_v7_duty_active' in pg_get_functiondef('public.hc_v7_fee_list()'::regprocedure))=0 or position('overdue' in pg_get_functiondef('public.hc_v7_bulk_targets(text)'::regprocedure))=0 or to_regprocedure('public.hc_v7_family_links()') is null then raise exception 'Expected the RC12 fee, family and reminder upgrades';end if;
end $$;
create table if not exists public.hc13_identity (
 directory_id uuid primary key references public.hc_student_directory(id),programme text check(length(programme)<=100),
 block text check(length(block)<=80), photo text check(length(photo)<=110000 and photo ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*$'));
alter table public.hc13_identity enable row level security;
revoke all on public.hc13_identity from public,anon,authenticated;
create or replace function public.hc13_profile(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('programme',coalesce(i.programme,to_jsonb(d)->>'programme'),'block',coalesce(i.block,to_jsonb(d)->>'block_name'),'photo',i.photo)
 from public.hc_student_directory d left join public.hc13_identity i on i.directory_id=d.id
 where d.id=p_id and (public.hc_v7_duty_active(auth.uid(),'admin') or exists(select from public.hc_v7_identity_for_user(auth.uid()) u where u.directory_id=d.id and u.user_id=auth.uid()))
$$;
create or replace function public.hc13_save(p_id uuid,p_programme text,p_block text,p_photo text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Master only'; end if;
 insert into public.hc13_identity values(p_id,nullif(trim(p_programme),''),nullif(trim(p_block),''),nullif(p_photo,''))
 on conflict(directory_id) do update set programme=excluded.programme,block=excluded.block,photo=excluded.photo;
 insert into public.hc_v7_attendance_audit(event,actor,directory_id) values('identity_updated',auth.uid(),p_id);
end $$;
create or replace function public.hc13_history(p_id uuid) returns table(event text,actor uuid,stamp timestamptz) language sql stable security definer set search_path='' as $$
 select a.event,a.actor,a.occurred_at from public.hc_v7_attendance_audit a where public.hc_v7_duty_active(auth.uid(),'admin') and a.directory_id=p_id and a.event in ('qr_created','qr_disable','qr_regenerate','identity_updated') order by a.occurred_at desc
$$;
create or replace function public.hc13_activity(p_date date) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('programme',coalesce(i.programme,to_jsonb(d)->>'programme'),'block',coalesce(i.block,to_jsonb(d)->>'block_name'),'operator',p.full_name,'delegated',case when t.recorded_by is not null then x.assignment_id is not null end) order by t.full_name),'[]'::jsonb)
 from public.hc_v7_register(p_date) t join public.hc_student_directory d on d.id=t.student_id
 left join public.hc13_identity i on i.directory_id=t.student_id
 left join public.profiles p on p.id=t.recorded_by
 left join public.hc_v7_attendance_draft x on x.student_id=t.student_id and x.attendance_date=p_date
$$;
create or replace function public.hc13_collections() returns table(month_ist text,receipts bigint,collected numeric) language sql stable security definer set search_path='' as $$
select to_char(x.created_at at time zone 'Asia/Kolkata','YYYY-MM'),count(*),sum(x.amount)
from public.hc_v7_payments x where public.hc_v7_duty_active(auth.uid(),'admin') group by 1 order by 1 desc
$$;
alter table public.hc_v7_attendance_assignments drop constraint if exists hc_v7_attendance_assignments_scope_type_check;
alter table public.hc_v7_attendance_assignments add constraint hc_v7_attendance_assignments_scope_type_check check(scope_type in ('all','year','course','room','selected','block'));
create or replace function public.hc_v7_assignment_match(p_scope text,p_values text[],p_directory uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.hc_student_directory d where d.id=p_directory and case p_scope
when 'all' then true when 'year' then d.academic_year=any(p_values) when 'course' then d.course=any(p_values)
when 'block' then coalesce((select i.block from public.hc13_identity i where i.directory_id=d.id),to_jsonb(d)->>'block_name')=any(p_values) when 'room' then d.room_number=any(p_values) when 'selected' then d.id::text=any(p_values) else false end)
$$;
create or replace function public.hc_v7_assignment_create(p_user uuid,p_permissions text[],p_scope text,p_values text[],p_minutes integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 if not public.hc_v7_delegator() then raise exception 'Delegation denied'; end if;
 if not exists(select 1 from public.hc_v7_identity_map() m where m.user_id=p_user) then raise exception 'Representative must be an active linked student'; end if;
 if p_permissions is null or cardinality(p_permissions)=0 or array_position(p_permissions,null) is not null or not(p_permissions <@ array['open','scan','confirm','manual','progress','search']::text[]) then raise exception 'Invalid delegated permissions'; end if;
 if p_scope is null or p_scope not in ('all','year','course','room','selected','block') or p_values is null or array_position(p_values,null) is not null or (p_scope<>'all' and cardinality(p_values)=0) then raise exception 'Invalid scope'; end if;
 if p_minutes is null or p_minutes<1 or p_minutes>(case when public.hc_is_admin() then 43200 else 1440 end) then raise exception 'Duration outside permitted range'; end if;
 if p_scope<>'all' and not exists(select 1 from public.hc_student_directory d where public.hc_v7_assignment_match(p_scope,p_values,d.id) and public.hc_attendance_eligible(d.id)) then raise exception 'Scope contains no eligible students'; end if;
 insert into public.hc_v7_attendance_assignments(representative_id,assigned_by,permissions,scope_type,scope_values,expires_at)
 values(p_user,auth.uid(),p_permissions,p_scope,p_values,now()+make_interval(mins=>p_minutes)) returning id into v;
 insert into public.hc_v7_attendance_audit(event,actor,assignment_id,details) values('assignment_created',auth.uid(),v,jsonb_build_object('scope',p_scope,'values',p_values,'permissions',p_permissions));
 insert into public.hc_notifications(user_id,title,body) values(p_user,'Attendance powers assigned','A temporary attendance assignment is available in your dashboard.');
 return v;
end $$;
create or replace function public.hc_v7_capabilities() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare staff boolean:=public.hc_v7_attendance_staff(); master boolean:=public.hc_is_admin(); delegate boolean:=public.hc_v7_delegator();
 assignments jsonb:='[]'::jsonb; can_scan boolean:=false; can_manual boolean:=false; can_progress boolean:=false; can_search boolean:=false;
begin
 if public.current_app_role()='student' and exists(select 1 from public.hc_v7_identity_for_user(auth.uid())) then
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'permissions',a.permissions,'scope_type',a.scope_type,'scope_values',a.scope_values,'expires_at',a.expires_at)),'[]'::jsonb),
   coalesce(bool_or(a.permissions && array['open','scan']::text[]),false),coalesce(bool_or('manual'=any(a.permissions)),false),coalesce(bool_or('progress'=any(a.permissions)),false),coalesce(bool_or('search'=any(a.permissions)),false)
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
 select jsonb_build_object('directory_id',d.id,'full_name',d.full_name,'admission_number',d.admission_number,'course',d.course,'academic_year',d.academic_year,'room_number',d.room_number,'status',
 case when exists(select 1 from public.hc_attendance_sessions s where s.attendance_date=day) then 'finalized'
 when public.hc_stage41_is_on_leave(d.id,day) then 'on_leave' when exists(select 1 from public.hc_v7_attendance_draft x where x.attendance_date=day and x.student_id=d.id) then 'already_present' else 'eligible' end,
 'can_confirm',public.hc_v7_attendance_staff() or public.hc_v7_assignment_for(target,'confirm') is not null) into result from public.hc_student_directory d where d.id=target;
 return result||jsonb_build_object('photo',(select i.photo from public.hc13_identity i where i.directory_id=target));
end $$;

create or replace function public.hc13_edit(p_id uuid,p_permissions text[],p_scope text,p_values text[],p_minutes int) returns uuid language plpgsql security definer set search_path='' as $$
declare a public.hc_v7_attendance_assignments; next_id uuid;
begin
 if not public.hc_v7_delegator() then raise exception 'Delegation denied';end if;
 select * into a from public.hc_v7_attendance_assignments where id=p_id and revoked_at is null and expires_at>now() and not legacy and (assigned_by=auth.uid() or public.hc_is_admin()) for update;
 if not found then raise exception 'Cannot edit assignment';end if;
 update public.hc_v7_attendance_assignments set revoked_at=now() where id=p_id;
 next_id:=public.hc_v7_assignment_create(a.representative_id,p_permissions,p_scope,p_values,p_minutes);
 insert into public.hc_v7_attendance_audit(event,actor,assignment_id,details) values('assignment_replaced',auth.uid(),p_id,jsonb_build_object('replacement',next_id));
 return next_id;
end $$;
alter table public.hc_v7_attendance_assignments add column if not exists expiry_notified boolean not null default false;
update public.hc_v7_attendance_assignments set expiry_notified=true where expires_at<=now() and not expiry_notified and not exists(select 1 from pg_proc where proname='hc13_expiry');
create or replace function public.hc13_expiry() returns void language plpgsql security definer set search_path='' as $$
begin
 with due as (update public.hc_v7_attendance_assignments set expiry_notified=true where not expiry_notified and revoked_at is null and expires_at<=now() and expires_at>now()-interval '1 day' returning representative_id)
 insert into public.hc_notifications(user_id,title,body) select distinct representative_id,'Attendance assignment expired','A temporary attendance assignment has ended. Refresh access to see any remaining powers.' from due where public.hc_v7_duty_active(representative_id,'student');
end $$;
revoke all on function public.hc13_expiry() from public,anon,authenticated;
revoke all on function public.hc13_edit(uuid,text[],text,text[],integer),public.hc13_profile(uuid),public.hc13_save(uuid,text,text,text),public.hc13_history(uuid),public.hc13_activity(date),public.hc13_collections() from public,anon;
grant execute on function public.hc13_edit(uuid,text[],text,text[],integer),public.hc13_profile(uuid),public.hc13_save(uuid,text,text,text),public.hc13_history(uuid),public.hc13_activity(date),public.hc13_collections() to authenticated;

create or replace function public.hc13_meals() returns table(day date,student text,meals text[]) language sql stable security definer set search_path='' as $$
 select d.meal_date,r.student_name,r.meals from
 (select meal_date from public.hc_v7_meal_days where meal_date<=(now() at time zone 'Asia/Kolkata')::date+1 order by meal_date desc limit 30) d
 cross join lateral public.hc_v7_meal_report(d.meal_date) r
 where public.hc_v7_duty_active(auth.uid(),'parent') and exists(select from public.guardian_links g where g.student_id=r.student_id and g.guardian_user_id=auth.uid() and g.verified is true)
 order by 1 desc,2
$$;
create table if not exists public.hc13_review_requests(account uuid,fee uuid,requested timestamptz default now(),primary key(account,fee));
alter table public.hc13_review_requests enable row level security;
revoke all on public.hc13_review_requests from public,anon,authenticated;
create or replace function public.hc13_query_fee(p_fee uuid) returns void language plpgsql security definer set search_path='' as $$
declare f record;
begin
 if not (public.hc_v7_duty_active(auth.uid(),'student') or public.hc_v7_duty_active(auth.uid(),'parent')) then raise exception 'Student or linked parent only';end if;
 select * into f from public.hc_v7_fee_list() where id=p_fee and amount>paid;
 if not found then raise exception 'Fee unavailable';end if;
 insert into public.hc13_review_requests(account,fee) values(auth.uid(),p_fee) on conflict(account,fee) do update set requested=now() where public.hc13_review_requests.requested<now()-interval '1 day';
 if not found then raise exception 'Already requested in the last 24 hours';end if;
 insert into public.hc_notifications(user_id,title,body) select p.id,'Fee review requested',q.full_name||' requested review of '||f.student_name||' · '||f.label from public.profiles p cross join public.profiles q where q.id=auth.uid() and public.hc_v7_duty_active(p.id,'admin');
 if not found then raise exception 'No active Master';end if;
end $$;
revoke all on function public.hc13_query_fee(uuid),public.hc13_meals() from public,anon;
grant execute on function public.hc13_query_fee(uuid),public.hc13_meals() to authenticated;

-- Only final absences, corrected results and recorded leave movements generate family alerts.
create or replace function public.hc13_family_event() returns trigger language plpgsql security definer set search_path='' as $$
declare sid uuid; heading text; msg text; cat text;
begin
 if tg_table_name='hc_daily_attendance' then
   if tg_op='UPDATE' then
    if new.status is not distinct from old.status then return new;end if; insert into public.hc_v7_attendance_audit(event,actor,directory_id,details) values('official_status_changed',auth.uid(),new.student_id,jsonb_build_object('date',new.attendance_date,'from',old.status,'to',new.status));
    heading:='Attendance corrected';
   elsif new.status='absent' then heading:='Attendance alert';
   else return new;end if;
   sid:=new.student_id;cat:='attendance';
   msg:=new.attendance_date::text||' · '||replace(new.status,'_',' ');
 else
   if new.event_type not in ('departure','return') then return new;end if;
   select l.student_id into sid from public.hc_leave_requests l where l.id=new.leave_id and l.status='approved';
   cat:='leave';heading:=case when new.event_type='departure' then 'Hostel departure' else 'Hostel return' end;
   msg:='Movement recorded on '||to_char(coalesce(new.recorded_at,now()) at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI')||' IST.';
 end if;
 if sid is null then return new;end if;
 insert into public.hc_notifications(user_id,title,body,hc_v7_category)
 select q.user_id,heading,msg,cat from public.hc_student_directory d join public.students s on lower(trim(s.admission_number))=lower(trim(d.admission_number)) cross join lateral public.hc_v7_identity_for_user(s.user_id) q where d.id=sid and q.directory_id=d.id and public.hc_v7_duty_active(q.user_id,'student');
 return new;
end $$;
revoke all on function public.hc13_family_event() from public,anon,authenticated;
create or replace trigger hc13_official after insert or update of status on public.hc_daily_attendance for each row execute function public.hc13_family_event();
create or replace trigger hc13_movement after insert on public.hc_leave_movements for each row execute function public.hc13_family_event();

alter table public.hc_user_permissions add column if not exists hc13_until timestamptz;
create or replace function public.hc13_permission_audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.enabled is not distinct from new.enabled and old.hc13_until is not distinct from new.hc13_until and old.permission=new.permission and old.user_id=new.user_id then return new;end if;
 insert into public.hc_v7_attendance_audit(event,actor,details) values('permission_change',auth.uid(),jsonb_build_object('action',tg_op,'account',coalesce(new.user_id,old.user_id),'permission',coalesce(new.permission,old.permission),'previous',old.enabled,'enabled',new.enabled,'until',new.hc13_until));
 return null;
end $$;
revoke all on function public.hc13_permission_audit() from public,anon,authenticated;
create or replace trigger hc13_permissions after insert or update or delete on public.hc_user_permissions for each row execute function public.hc13_permission_audit();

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
                                                                                                                                                                                                                                  AND hp.enabled = true AND (hp.hc13_until is null or hp.hc13_until>now()) AND public.hc_v7_duty_active(auth.uid(),p.role::text)
                                                                                                                                                                                                                                        )
                                                                                                                                                                                                                                            );
                                                                                                                                                                                                                                            $function$;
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
             return query select hp.permission,hp.enabled and (hp.hc13_until is null or hp.hc13_until>now()) from public.hc_user_permissions hp where hp.user_id=p_user_id;
             end; $function$;
create or replace function public.hc13_deadlines(p_user_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(permission,hc13_until),'{}'::jsonb) from public.hc_user_permissions where user_id=p_user_id and enabled and hc13_until>now() and public.hc_v7_duty_active(auth.uid(),'admin')
$$;
create or replace function public.hc13_grant(p_user_id uuid,p_permissions jsonb,p_until jsonb) returns void language plpgsql security definer set search_path='' as $$
declare k text; u timestamptz;
begin
 if not public.hc_v7_duty_active(auth.uid(),'admin') or not exists(select from public.profiles p where p.id=p_user_id and public.hc_v7_duty_active(p.id,p.role::text)) then raise exception 'Requires active Master and active account';end if;
 if jsonb_typeof(p_until) is distinct from 'object' then raise exception 'Expiry map required';end if;
 perform public.hc_set_user_permissions(p_user_id,p_permissions);
 for k in select jsonb_object_keys(p_permissions) loop
 u:=case when p_permissions->>k='true' then (p_until->>k)::timestamptz end;
 if u is not null and (not isfinite(u) or u<=now() or k not in ('students_view','attendance_correct','movement_manage','leave_view','reports_view','room_verify','room_change_approve') or not public.hc_v7_duty_active(p_user_id,'warden')) then raise exception 'Use a future expiry for a supported Warden permission';end if;
 update public.hc_user_permissions set hc13_until=u where user_id=p_user_id and permission=k and hc13_until is distinct from u;
 end loop;
end $$;
revoke all on function public.hc13_grant(uuid,jsonb,jsonb),public.hc13_deadlines(uuid) from public,anon;
grant execute on function public.hc13_grant(uuid,jsonb,jsonb),public.hc13_deadlines(uuid) to authenticated;
do $$ begin
if exists(select from pg_extension where extname='pg_cron') then
perform cron.schedule('hc-v7-overdue','5 * * * *','select public.hc_v7_overdue_check()');
perform cron.schedule('hc13-expiry','*/5 * * * *','select public.hc13_expiry()');
else raise warning 'pg_cron missing. Scheduled alerts inactive.';end if;
end $$;
COMMIT;
