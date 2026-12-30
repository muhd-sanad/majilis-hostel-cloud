begin;
alter table auth.users add column if not exists email_confirmed_at timestamptz;
insert into auth.users(id,email,email_confirmed_at) select test_uuid(i),'test'||i||'@example.invalid',now() from (values(101),(6))t(i) on conflict(id) do update set email=excluded.email,email_confirmed_at=now();
do $$
declare c jsonb; k text;f uuid;d date:=(now() at time zone 'Asia/Kolkata')::date;q jsonb;
begin
set local role authenticated;perform test_as(101);perform hc15_phone('9876543210',true);
perform test_as(6);perform hc15_phone('9876543211',true);
begin perform hc15_verify();raise exception 'unexpected';exception when others then if sqlerrm<>'Master only' then raise;end if;end;
perform test_as(1);
perform test_assert(exists(select from jsonb_array_elements(hc15_staff()) t where t->>'id'=test_uuid(2)::text),'staff list');perform test_assert(not exists(select from jsonb_array_elements(hc15_staff(test_uuid(2))) t where t->>'id'=test_uuid(2)::text),'remove staff');perform hc15_verify(test_uuid(101),'+919876543210');
perform hc15_verify(test_uuid(6),'+919876543211');
c:=hc14_settings()->'settings';
for k in select jsonb_object_keys(c->'rules') loop c:=jsonb_set(c,array['rules',k,'wa'],'true');end loop;
c:=jsonb_set(c,'{rules,family,email}','true');
perform hc14_settings(c||'{"whatsapp":true,"email":true,"enabled":true,"time":"00:00"}',(hc14_settings()->>'revision')::bigint);
f:=hc_v7_fee_create(test_uuid(1101),'RC15',200,d+3);
perform hc_v7_bulk_send(gen_random_uuid(),'announcement',array[test_uuid(101)],'Meeting','Lobby at 6');
reset role;
perform hc_v7_overdue_check();perform hc_v7_overdue_check();
perform test_assert((select count(*)=4 from hc14.wa where fee=f),'student and parent');
perform test_assert(exists(select from hc14.mail where notice like '%Lobby%'),'announcement mail');
set local role authenticated;perform test_as(1);
perform hc_v7_fee_pay_once(f,40,gen_random_uuid());perform hc_v7_fee_pay_once(f,160,gen_random_uuid());
perform test_as(6);perform hc15_phone('9876543212',true);reset role;
q:=hc15_claim();
perform test_assert(jsonb_array_length(q)=3 and q::text like '%Lobby%' and q::text not like '%9876543211%' and q::text like '%partial%' and q::text like '%paid%','changed contact and paid exclusion');
perform hc15_finish((q->0->>'id')::uuid,200);
perform test_assert(exists(select from hc14.wa where state='accepted'),'accepted');
end $$;
rollback;

