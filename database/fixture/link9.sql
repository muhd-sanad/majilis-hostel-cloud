CREATE OR REPLACE FUNCTION public.hc_stage43_link_parent(p_parent_email text,p_admission_number text,p_relationship text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE parent_id uuid; student_row_id uuid; directory_id uuid; relation text;
BEGIN
 IF NOT public.hc_is_admin() THEN RAISE EXCEPTION 'Only Master may verify parent links'; END IF;
 IF length(trim(coalesce(p_parent_email,'')))<5 OR length(trim(coalesce(p_admission_number,'')))=0 THEN RAISE EXCEPTION 'Parent email and admission number required'; END IF;
 relation:=trim(coalesce(p_relationship,''));
 IF length(relation)<2 OR length(relation)>60 THEN RAISE EXCEPTION 'Enter a valid relationship'; END IF;
 SELECT u.id INTO parent_id FROM auth.users u JOIN public.profiles p ON p.id=u.id
 WHERE lower(u.email)=lower(trim(p_parent_email)) AND p.role='parent';
 IF parent_id IS NULL THEN RAISE EXCEPTION 'Approved parent account not found for this email'; END IF;
 SELECT d.id INTO directory_id FROM public.hc_student_directory d WHERE d.admission_number=trim(p_admission_number);
 IF directory_id IS NULL THEN RAISE EXCEPTION 'Student not found in directory'; END IF;
 SELECT s.id INTO student_row_id FROM public.students s WHERE s.admission_number=trim(p_admission_number) ORDER BY s.created_at LIMIT 1;
 IF student_row_id IS NULL THEN RAISE EXCEPTION 'Student account must be approved and linked first'; END IF;
 IF EXISTS(SELECT 1 FROM public.guardian_links WHERE student_id=student_row_id AND guardian_user_id=parent_id) THEN
  UPDATE public.guardian_links SET relationship=relation,verified=true WHERE student_id=student_row_id AND guardian_user_id=parent_id;
 ELSE
  INSERT INTO public.guardian_links(student_id,guardian_user_id,relationship,verified) VALUES(student_row_id,parent_id,relation,true);
 END IF;
 RETURN 'Verified parent linked to student';
END $$;
begin;
insert into auth.users(id,email) values(test_uuid(7),'parent@example.invalid');
set local role authenticated;
select test_as(1);
select hc_stage43_link_parent('parent@example.invalid','S101','Mother');
select hc_v7_fee_create(test_uuid(1101),'Link test',150,current_date+5);
reset role;
select test_assert((select count(*)=1 from hc_notifications n join hc53_push_queue q on q.notification_id=n.id where n.user_id=test_uuid(7) and n.body like '%Link test%'),'linked notification');
rollback;
