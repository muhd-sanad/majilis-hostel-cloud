-- Apply to RC11 only. Preserve the Master fee register and enforce active verified family access.
BEGIN;
create or replace function public.hc_v7_fee_list() returns table(id uuid,student_id uuid,student_name text,label text,amount numeric,paid numeric,due_date date,extended_until date,status text,phone text) language sql stable security definer set search_path='' as $$
select f.id,s.id,s.full_name,f.label,f.amount,p.paid,f.due_date,f.extended_until,case when p.paid>=f.amount then 'paid' when coalesce(f.extended_until,f.due_date)<(now() at time zone 'Asia/Kolkata')::date then 'overdue' when p.paid>0 then 'partial' else 'unpaid' end,case when public.hc_v7_fee_manager() then pr.phone else null end
from public.hc_v7_fees f join public.students s on s.id=f.student_id left join public.profiles pr on pr.id=s.user_id cross join lateral(select coalesce(sum(x.amount),0) paid from public.hc_v7_payments x where x.fee_id=f.id)p
where auth.uid() is not null and public.hc_actor_not_archived() and (public.hc_v7_fee_manager() or (public.can_access_student(s.id) and (
 (public.hc_v7_duty_active(auth.uid(),'student') and s.user_id=auth.uid())
 or (public.hc_v7_duty_active(auth.uid(),'parent') and public.hc_v7_duty_active(s.user_id,'student')
 and exists (select 1 from public.guardian_links g where g.student_id=s.id and g.guardian_user_id=auth.uid() and g.verified is true))
))) order by f.due_date,s.full_name $$;
revoke all on function public.hc_v7_fee_list() from public,anon;
grant execute on function public.hc_v7_fee_list() to authenticated;
COMMIT;
