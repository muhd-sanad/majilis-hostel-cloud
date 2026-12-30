begin;
do $$
declare lid uuid:=gen_random_uuid(); day date:=current_date-55; t uuid;
begin
insert into hc_leave_requests(id,student_id,start_date,end_date,status) values(lid,test_uuid(2101),day,day,'approved');
insert into hc_leave_movements values(lid,'departure',now(),test_uuid(2)),(lid,'return',now(),test_uuid(2));
insert into hc_daily_attendance(student_id,attendance_date,status) values(test_uuid(2101),day,'absent');
update hc_daily_attendance set status='present' where student_id=test_uuid(2101) and attendance_date=day;
perform test_assert((select count(*)=4 from hc_notifications where user_id=test_uuid(6) and title in ('Attendance corrected','Attendance alert','Hostel departure','Hostel return') and body like 'Synthetic student 101:%'),'linked family events');
perform test_assert(not exists(select from hc_notifications where user_id=test_uuid(7) and title in ('Attendance corrected','Attendance alert','Hostel departure','Hostel return')),'unverified');
set local role authenticated;perform test_as(1);
perform test_assert(hc_v7_qr_resolve('not-a-credential')->>'status'='invalid','bad token');
reset role;
insert into profiles select test_uuid(555),'student','New Student',null;
insert into hc_account_status values(test_uuid(555),'active');
insert into students(id,user_id,admission_number,full_name) values(test_uuid(1555),test_uuid(555),'S555','New Student');
insert into hc_student_directory values(test_uuid(2555),'New Student','S555','1','Course','71',now());
set local role authenticated;perform test_as(555);
select token into t from hc_v7_my_identity();
perform test_assert(t is not null,'new student identity');
perform test_as(6);perform test_as(555);
perform test_assert((select token=t from hc_v7_my_identity()),'stable on sign-in');
end $$;
rollback;
