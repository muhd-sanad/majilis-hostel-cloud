begin;
do $$
declare result jsonb; ids uuid[]; old_count int;
begin
set local role authenticated;perform test_as(1);
perform hc_v7_fee_create(test_uuid(1101),'RC6',175,current_date+1);
perform hc_v7_fee_create(test_uuid(1101),'RC6 previous',25,current_date-1);
perform test_assert((select count(*)=2 from jsonb_to_recordset(hc_v7_bulk_targets('pending')) as x(id uuid,balance numeric) where x.id in (test_uuid(101),test_uuid(6)) and x.balance=200),'aggregated parent and student');
perform test_assert(jsonb_array_length(hc_v7_bulk_targets('announcement'))=301,'all eligible');
result:=hc_v7_bulk_send(test_uuid(99901),'pending',array[test_uuid(101),test_uuid(101),test_uuid(7),test_uuid(151)],'','');
perform test_assert(result='{"inboxes":1,"queued":1,"skipped":2}'::jsonb,'duplicate unpaid unverified and paid filtering');
perform test_assert(result=hc_v7_bulk_send(test_uuid(99901),'pending',array[test_uuid(101)],'',''),'safe retry');
reset role;
perform test_assert((select count(*)=1 from hc_notifications where hc_v7_category='direct_broadcast'),'no extra mirroring');
set local role authenticated;perform test_as(1);
select array_agg(x.id) into ids from jsonb_to_recordset(hc_v7_bulk_targets('announcement')) as x(id uuid);
result:=hc_v7_bulk_send(test_uuid(99902),'announcement',ids,'Hostel update','Check dining hours.');
perform test_assert(result='{"inboxes":301,"queued":301,"skipped":0}'::jsonb,'300 students + verified parent');
perform test_as(6);
perform test_assert(hc_v7_bulk_targets('pending')='[]'::jsonb,'parent cannot enumerate');
begin perform hc_v7_bulk_send(test_uuid(99903),'pending',ids,'',''); raise exception 'unauthorized send';exception when raise_exception then if sqlerrm<>'Master only' then raise; end if;end;
reset role;
perform test_assert((select count(*)=302 from hc53_push_queue q join hc_notifications n on n.id=q.notification_id where n.hc_v7_category='direct_broadcast'),'one job per notification');
end $$;
rollback;
