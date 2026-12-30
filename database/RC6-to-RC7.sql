-- For Supabase with the existing RC6 schema. Preserve accounts, grants and attendance rows.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $verify$
BEGIN
 IF to_regprocedure('public.hc_v7_bulk_send(uuid,text,uuid[],text,text)') is null
 OR position('attendance_delegate' in pg_get_functiondef('public.hc_set_user_permissions(uuid,jsonb)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Expected the RC6 permission setter. No changes made.'; END IF;
END $verify$;
ALTER TABLE public.hc_user_permissions
 DROP CONSTRAINT IF EXISTS hc_user_permissions_permission_check,
 ADD CONSTRAINT hc_user_permissions_permission_check CHECK (permission IN
 ('students_view','attendance_manage','attendance_correct','movement_manage','leave_view','reports_view','room_verify','room_change_approve','leave_final_approve','complaints_view','parent_link_manage','attendance_delegate'));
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
 return result;
end $$;
COMMIT;
