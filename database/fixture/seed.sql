create function public.test_uuid(n int) returns uuid language sql immutable as $$select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
insert into profiles select test_uuid(n),role,'Synthetic '||role,null from (values(1,'admin'),(2,'warden'),(3,'warden'),(4,'principal'),(5,'worker'),(6,'parent'),(7,'parent')) v(n,role);
insert into hc_account_status select id,'active' from profiles;
insert into profiles select test_uuid(n),'student','Synthetic student '||n,null from generate_series(100,399)n;
insert into students(id,user_id,admission_number,full_name) select test_uuid(n+1000),test_uuid(n),'S'||n,'Synthetic student '||n from generate_series(100,399)n;
insert into hc_student_directory select test_uuid(n+2000),'Synthetic student '||n,'S'||n,(n%3+1)::text,'Test course',(n%20)::text,now() from generate_series(100,399)n;
insert into hc_account_status select test_uuid(n),'active' from generate_series(100,399)n;
insert into guardian_links values(test_uuid(1101),test_uuid(6),true,'parent'),(test_uuid(1101),test_uuid(7),false,'parent');
insert into hc_user_permissions values(test_uuid(2),'attendance_manage',true,test_uuid(1),now()),(test_uuid(2),'attendance_delegate',true,test_uuid(1),now()),(test_uuid(3),'attendance_manage',true,test_uuid(1),now());
