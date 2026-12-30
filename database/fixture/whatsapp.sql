begin;
insert into auth.users(id) select test_uuid(n) from (values(101),(6),(7),(151)) t(n) on conflict do nothing;
update profiles set phone='+919900000'||right(id::text,3) where id in(select id from auth.users);
insert into hc_v7_verified_contacts(user_id,phone) select id,phone from profiles where phone like '+919900000%';
do $$
declare f uuid;k uuid;r record;
begin
set local role authenticated;
perform test_as(1);
f:=hc_v7_fee_create(test_uuid(1101),'Next month',100,current_date+10);
perform hc_v7_fee_pay_once(f,40,test_uuid(9000));
perform hc_v7_fee_create(test_uuid(1101),'Prior month',200,current_date-3);
perform test_assert((select count(*)=2 from hc_v7_wa_targets('pending')),'student and verified parent');
perform test_assert((select count(*)=3 from hc_v7_wa_targets('announcement')),'announcement includes paid student but no unverified parent');
perform test_assert((select jsonb_array_length(fees)=1 from hc_v7_wa_targets('overdue',test_uuid(101))),'only overdue');
select * into strict r from hc_v7_wa_targets('pending',test_uuid(6));
perform test_assert(jsonb_array_length(r.fees)=2 and r.fees @> '[{"balance":60}]','partial plus overdue');
k:=hc_v7_wa_prepare('pending',r.recipient,r.phone,r.fees);
perform hc_v7_wa_sent(k);
perform test_assert((select last_sent is not null from hc_v7_wa_targets('pending',test_uuid(6))),'confirmed');
perform hc_v7_fee_pay_once(f,60,test_uuid(9001));
begin perform hc_v7_wa_prepare('pending',r.recipient,r.phone,r.fees);raise exception 'stale balance';exception when raise_exception then if sqlerrm not like 'Recipient or fees changed%' then raise;end if;end;
perform test_as(5);
perform test_assert(not exists(select from hc_v7_wa_targets('announcement')),'worker denied');
reset role;
end $$;
rollback;

