begin;
alter table auth.users add column if not exists email_confirmed_at timestamptz;
insert into auth.users(id,email,email_confirmed_at) values(test_uuid(1),'master@example.invalid',now()) on conflict(id) do update set email=excluded.email,email_confirmed_at=now();
do $$
declare c jsonb;q jsonb;f uuid;
begin
set local role authenticated;perform test_as(1);c:=hc14_settings();
perform hc14_settings(jsonb_set(jsonb_set(c->'settings','{rules,new,student}','false'),'{rules,new,inbox}','false')||'{"limit":1}',1,true);
f:=hc_v7_fee_create(test_uuid(1101),'Parent only',44,current_date+42);
reset role;
perform test_assert((select count(*)=1 from hc53_push_queue qx join hc_notifications n on n.id=qx.notification_id where n.hc14_fee=f and n.user_id=test_uuid(6)),'parent only');
perform test_assert(not exists(select from hc_notifications where hc14_fee=f and hc_v7_deleted_at is null),'inbox off');
insert into hc14.mail(uid,code) values(test_uuid(1),'test');
q:=hc14_claim();perform test_assert(jsonb_array_length(q)=1,'daily cap');
perform hc14_finish((q->0->>'id')::uuid,429);
perform test_assert(hc14_claim()='[]'::jsonb,'rolling cap');
perform test_assert(exists(select from hc14.mail where attempts=1 and state='waiting' and next_at>now()),'rate limit retry');
end $$;
rollback;
