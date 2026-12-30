BEGIN;
create or replace function public.hc_v7_bulk_targets(p_kind text) returns jsonb
language sql stable security definer set search_path='' as $$
with eligible as materialized (
 select s.id,s.user_id,s.full_name,s.admission_number
 from public.students s
 where public.hc_v7_duty_active(auth.uid(),'admin') and public.hc_v7_duty_active(s.user_id,'student')
 and p_kind in ('pending','overdue','announcement')
), balances as materialized (
 select f.student_id,sum(f.amount-f.paid) as balance,min(coalesce(f.extended_until,f.due_date)) as due
 from public.hc_v7_fee_list() f where (p_kind='pending' or (p_kind='overdue' and coalesce(f.extended_until,f.due_date)<(now() at time zone 'Asia/Kolkata')::date)) and f.amount>f.paid group by f.student_id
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
 string_agg(m.full_name||' ('||coalesce(m.admission_number,'—')||')'||case when m.balance is null then '' else ' · ₹'||round(m.balance,2)||' · Due '||to_char(m.due,'DD Mon YYYY') end, E'\n' order by m.id) as students,
 sum(m.balance) as balance,min(m.due) as due
 from people x join public.profiles p on p.id=x.uid join members m on m.id=x.id
 group by p.id,p.full_name,p.role
 union all
 select p.id,p.full_name,'parent'::text,'General notices only · no active student link',null::numeric,null::date
 from public.profiles p where p_kind='announcement' and public.hc_v7_duty_active(auth.uid(),'admin')
 and p.role='parent' and public.hc_v7_general_parent(p.id) and not exists(select from people x where x.uid=p.id)
)
select coalesce(jsonb_agg(to_jsonb(r) order by r.role desc,r.name,r.id),'[]'::jsonb) from recipients r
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
 insert into public.hc_notifications(user_id,title,body,hc_v7_category)
 select id,case when p_kind='pending' then 'Pending hostel fees' when p_kind='overdue' then 'Overdue hostel fees' else btrim(p_title) end,
 case when p_kind in ('pending','overdue') then students||E'\nSelected fee total: ₹'||round(balance,2)::text||E'\nEarliest due date: '||to_char(due,'DD Mon YYYY')||E'\nOpen Hostel Fees for details. Please clear the balance.' else btrim(p_body) end,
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

COMMIT;
