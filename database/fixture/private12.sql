begin;
insert into guardian_links values(test_uuid(1102),test_uuid(6),true,'Mother');
do $$
begin
set local role authenticated;perform test_as(1);
perform hc_v7_fee_create(test_uuid(1101),'First',175,current_date+2);
perform hc_v7_fee_create(test_uuid(1101),'Late',25,current_date-2);
perform hc_v7_fee_create(test_uuid(1102),'Other',80,current_date-2);
perform hc_v7_fee_create(test_uuid(1103),'Unrelated',999,current_date-2);
perform test_assert(hc_v7_bulk_send(test_uuid(99111),'overdue',array[test_uuid(101),test_uuid(6),test_uuid(7)],'secret','secret')='{"inboxes":2,"queued":2,"skipped":1}'::jsonb,'private queues');
perform test_as(101);
perform test_assert((select count(*) filter(where label in ('First','Other','Late','Unrelated'))=2 and bool_and(student_id=test_uuid(1101)) from hc_v7_fee_list()),'own fees');
perform test_as(6);
perform test_assert((select count(*) filter(where label in ('First','Other','Late','Unrelated'))=3 and bool_and(student_id in (test_uuid(1101),test_uuid(1102))) from hc_v7_fee_list()),'verified family');
perform test_as(7);
perform test_assert(not exists(select from hc_v7_fee_list()),'unverified denied');
reset role;
update guardian_links set verified=false where student_id=test_uuid(1102);
set local role authenticated;perform test_as(6);
perform test_assert((select count(*) filter(where label in ('First','Other','Late','Unrelated'))=2 and bool_and(student_id=test_uuid(1101)) from hc_v7_fee_list()),'unlink');
reset role;
perform test_assert(exists(select from hc_notifications where user_id=test_uuid(101) and title='Overdue hostel fees' and body like '%S101%25.00%' and body !~ 'S102|S103|secret|175.00'),'student');
perform test_assert(exists(select from hc_notifications where user_id=test_uuid(6) and title='Overdue hostel fees' and body like '%S101%25.00%S102%80.00%105.00%' and body !~ 'S103|secret|175.00'),'family');
end $$;
rollback;


