-- Run once on RC6 or RC7. No historical messages are sent.
begin;
set local lock_timeout='5s';
alter table public.hc_v7_verified_contacts add column if not exists verified_by uuid;
alter table public.hc_v7_verified_contacts add column if not exists profile_phone_at_check text;
create or replace function public.hc_v7_general_parent(u uuid) returns boolean
language sql stable security definer set search_path='' as $$
select public.hc_v7_duty_active(u,'parent') and (
exists(select from public.guardian_links g where g.guardian_user_id=u and g.verified is true)
or exists(select from public.registration_requests r where r.user_id=u and r.status='approved' and r.requested_role='parent' and r.hc_archived is not true))
$$;
revoke all on function public.hc_v7_general_parent(uuid) from public,anon,authenticated;
create or replace function public.hc_v7_contact_list() returns jsonb
language sql stable security definer set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'role',p.role,'phone',p.phone,
'number',v.phone,'verified',v.verified_at,'active',public.hc_v7_duty_active(p.id,p.role::text),
'current',v.phone is not null and (case when v.verified_by is null then v.phone=p.phone else v.profile_phone_at_check is not distinct from p.phone end),
'general',case when p.role='parent' then public.hc_v7_general_parent(p.id) else public.hc_v7_duty_active(p.id,'student') end,
'linked',(select string_agg(s.full_name||' · '||coalesce(s.admission_number,''),', ' order by s.full_name) from public.students s
where public.hc_v7_duty_active(s.user_id,'student') and ((p.role='student' and s.user_id=p.id) or (p.role='parent' and exists(select from public.guardian_links g where g.guardian_user_id=p.id and g.student_id=s.id and g.verified is true)))),
'duplicate',exists(select from public.hc_v7_verified_contacts z where z.phone=v.phone and z.user_id<>p.id))
order by p.full_name,p.id),'[]'::jsonb)
from public.profiles p left join public.hc_v7_verified_contacts v on v.user_id=p.id
where public.hc_v7_duty_active(auth.uid(),'admin') and p.role in ('student','parent')
and not exists(select from public.hc_archived_accounts a where a.user_id=p.id)
$$;
create or replace function public.hc_v7_contact_save(p_user uuid,p_phone text,p_previous text,p_profile text)
returns void language plpgsql security definer set search_path='' as $$
declare person public.profiles; num text;
begin
 if not public.hc_v7_duty_active(auth.uid(),'admin') then raise exception 'Master access required';end if;
 select * into person from public.profiles where id=p_user and role in ('student','parent') for update;
 if not found or person.phone is distinct from p_profile or (select phone from public.hc_v7_verified_contacts where user_id=p_user) is distinct from p_previous then raise exception 'Contact changed. Reload the list.';end if;
 if p_phone is null then delete from public.hc_v7_verified_contacts where user_id=p_user;return;end if;
 if not public.hc_v7_duty_active(p_user,person.role::text) or (person.role='parent' and not public.hc_v7_general_parent(p_user)) then raise exception 'Check registration, account status and parent approval.';end if;
 num:=regexp_replace(p_phone,'[ ()-]','','g');
 if num ~ '^[6-9][0-9]{9}$' then num:='+91'||num;
 elsif num ~ '^91[6-9][0-9]{9}$' then num:='+'||num;end if;
 if num !~ '^\+[1-9][0-9]{10,14}$' then raise exception 'Include the country code, e.g. +91 and 10 digits.';end if;
 perform pg_advisory_xact_lock(hashtext('hc-wa-number'),hashtext(num));
 if exists(select from public.hc_v7_verified_contacts where phone=num and user_id<>p_user) then raise exception 'Number already verified for another account. Check ownership first.';end if;
 insert into public.hc_v7_verified_contacts(user_id,phone,verified_at,verified_by,profile_phone_at_check) values(p_user,num,now(),auth.uid(),person.phone)
 on conflict(user_id) do update set phone=excluded.phone,verified_at=now(),verified_by=auth.uid(),profile_phone_at_check=excluded.profile_phone_at_check;
end $$;
revoke all on function public.hc_v7_contact_list(),public.hc_v7_contact_save(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.hc_v7_contact_list(),public.hc_v7_contact_save(uuid,text,text,text) to authenticated;

-- Use the installed inbox mirror and Firebase queue. A payment retry that adds no row creates no notice.
create or replace function public.hc_v7_fee_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare f public.hc_v7_fees; subject text; detail text; uid uuid;
begin
 if tg_table_name='hc_v7_payments' then
 select * into strict f from public.hc_v7_fees where id=new.fee_id;
 subject:='Hostel payment received';detail:='Payment received: ₹'||new.amount||'.';
 else
 f:=new;
 if tg_op='UPDATE' then
 if new.extended_until is not distinct from old.extended_until then return new;end if;
 subject:='Hostel fee deadline updated';
 else subject:='New hostel fee';end if;
 detail:='Due on '||to_char(coalesce(f.extended_until,f.due_date),'DD Mon YYYY')||'.';
 end if;
 select user_id into uid from public.students where id=f.student_id;
 if public.hc_v7_duty_active(uid,'student') then
 insert into public.hc_notifications(user_id,title,body,hc_v7_category) values(uid,subject,f.label||' · '||detail||' Open Hostel Fees for your current balance.','fee');
 end if;
 return new;
end $$;
revoke all on function public.hc_v7_fee_notice() from public,anon,authenticated;
create or replace trigger hc_v7_new_fee_notice after insert or update of extended_until on public.hc_v7_fees for each row execute function public.hc_v7_fee_notice();
create or replace trigger hc_v7_payment_notice after insert on public.hc_v7_payments for each row execute function public.hc_v7_fee_notice();
create or replace function public.hc_v7_notification_mirror() returns trigger language plpgsql security definer set search_path='' as $$ begin
if new.hc_v7_source is not null or new.hc_v7_category not in ('leave','late_entry','meal','attendance','fee','family_announcement') then return new; end if;
insert into public.hc_notifications(user_id,title,body,created_at,hc_v7_category,hc_v7_source)
select distinct g.guardian_user_id,new.title,s.full_name||': '||new.body,new.created_at,new.hc_v7_category,new.id
from public.students s join public.profiles sp on sp.id=s.user_id and sp.role='student' join public.guardian_links g on g.student_id=s.id and g.verified is true join public.profiles p on p.id=g.guardian_user_id and p.role='parent'
where s.user_id=new.user_id and public.hc_v7_duty_active(p.id,'parent') and not exists(select 1 from public.hc_account_status a where a.user_id=p.id and a.status='blocked') and not exists(select 1 from public.hc_archived_accounts a where a.user_id=p.id)
on conflict (user_id,hc_v7_source) where hc_v7_source is not null do nothing;
return new; end $$;
create or replace function public.hc_v7_wa_targets(p_kind text,p_user uuid default null)
returns table(recipient uuid,display_name text,audience text,phone text,fees jsonb,last_sent timestamptz)
language sql stable security definer set search_path='' as $$
with people as materialized (
select p.id,p.full_name::text as nm,p.role::text as audience,v.phone
from public.profiles p join public.hc_v7_verified_contacts v on v.user_id=p.id and (case when v.verified_by is null then v.phone=p.phone else v.profile_phone_at_check is not distinct from p.phone end)
where public.hc_v7_duty_active(auth.uid(),'admin') and (p_user is null or p.id=p_user)
and public.hc_v7_duty_active(p.id,p.role::text)
and (p.role in ('student','parent') or (p_kind='announcement' and (p.role in ('principal','warden') or public.hc_v7_worker_ok(p.id))))
and (p.role<>'parent' or (p_kind='announcement' and public.hc_v7_general_parent(p.id)) or exists(select 1 from public.guardian_links g where g.guardian_user_id=p.id and g.verified is true))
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
create or replace function public.hc_v7_bulk_targets(p_kind text) returns jsonb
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
 union all
 select p.id,p.full_name,'parent'::text,'General notices only · no active student link',null::numeric,null::date
 from public.profiles p where p_kind='announcement' and public.hc_v7_duty_active(auth.uid(),'admin')
 and p.role='parent' and public.hc_v7_general_parent(p.id) and not exists(select from people x where x.uid=p.id)
)
select coalesce(jsonb_agg(to_jsonb(r) order by r.role desc,r.name,r.id),'[]'::jsonb) from recipients r
$$;

COMMIT;
