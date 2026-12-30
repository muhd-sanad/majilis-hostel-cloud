-- Install on RC15 before replacing hc14-mail. No mail is queued by this migration.
begin;
create or replace function public.hc15_email_card(p_job uuid,p_address text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare card jsonb;
begin
 select jsonb_build_object('student',s.full_name,'label',f.label,
  'total',f.amount,'paid',x.paid,'balance',f.amount-x.paid,
  'due',coalesce(f.extended_until,f.due_date))
 into card
 from hc14.mail m
 join public.hc_v7_fees f on f.id=m.fee
 join public.students s on s.id=f.student_id and s.user_id=m.src
 join public.profiles p on p.id=m.uid
 join auth.users u on u.id=m.uid
 cross join hc14.config c
 cross join lateral (select coalesce(sum(t.amount),0) paid from public.hc_v7_payments t where t.fee_id=f.id) x
 where m.id=p_job and m.state='sending' and m.started>now()-interval '10 minutes'
 and m.code in ('new','extended','before7','before3','before1','due','late','late3','late7','paid','partial')
 and u.email_confirmed_at is not null and to_jsonb(u)->>'deleted_at' is null
 and lower(trim(u.email))=p_address
 and not exists(select from auth.users a where a.id<>u.id and lower(trim(a.email))=p_address and to_jsonb(a)->>'deleted_at' is null)
 and public.hc_v7_duty_active(s.user_id,'student') and public.hc_v7_duty_active(m.uid,p.role::text)
 and ((p.role='student' and m.uid=s.user_id) or
 (p.role='parent' and exists(select from public.guardian_links g where g.student_id=s.id and g.guardian_user_id=m.uid and g.verified is true)))
 and c.id and (c.settings->>'email')::boolean
 and (c.settings->'rules'->m.code->>'email')::boolean
 and (c.settings->'rules'->m.code->>(p.role::text))::boolean
 and x.paid between 0 and f.amount
 and ((m.code='paid' and x.paid=f.amount)
 or (m.code='partial' and x.paid>0 and x.paid<f.amount)
 or (m.code not in ('partial','paid') and x.paid<f.amount and coalesce(f.extended_until,f.due_date)=m.due));
 if card is null then
  update hc14.mail set state='skipped',reason='Recipient access or fee status changed' where id=p_job and state='sending';
 end if;
 return card;
end $$;
revoke all on function public.hc15_email_card(uuid,text) from public,anon,authenticated;
grant execute on function public.hc15_email_card(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
