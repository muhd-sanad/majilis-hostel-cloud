BEGIN;
CREATE OR REPLACE FUNCTION public.hc_v7_family_links() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.hc_v7_duty_active(auth.uid(),'admin') THEN RAISE EXCEPTION 'Active Master required'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
 'parent_id',g.guardian_user_id,'student_id',g.student_id,'parent',p.full_name,
 'email',u.email,'student',s.full_name,'admission',s.admission_number,
 'relationship',g.relationship,'verified',g.verified,'revision',g.xmin::text)
 ORDER BY p.full_name,s.full_name,g.student_id),'[]'::jsonb)
 FROM public.guardian_links g LEFT JOIN public.profiles p ON p.id=g.guardian_user_id
 LEFT JOIN auth.users u ON u.id=g.guardian_user_id LEFT JOIN public.students s ON s.id=g.student_id);
END $$;

CREATE OR REPLACE FUNCTION public.hc_v7_manage_link(p_parent uuid,p_student uuid,p_revision text,p_action text,p_relationship text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF NOT public.hc_v7_duty_active(auth.uid(),'admin') THEN RAISE EXCEPTION 'Active Master required'; END IF;
 PERFORM 1 FROM public.guardian_links WHERE guardian_user_id=p_parent AND student_id=p_student FOR UPDATE;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 THEN RAISE EXCEPTION 'Missing or duplicate link. Refresh and check the records.'; END IF;
 IF p_action='edit' AND p_relationship IN ('Mother','Father','Guardian') THEN
 UPDATE public.guardian_links SET relationship=p_relationship WHERE guardian_user_id=p_parent AND student_id=p_student AND xmin::text=p_revision;
 ELSIF p_action='unlink' THEN
 DELETE FROM public.guardian_links WHERE guardian_user_id=p_parent AND student_id=p_student AND xmin::text=p_revision;
 ELSE RAISE EXCEPTION 'Invalid action or relationship'; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Link changed. Refresh before trying again.'; END IF;
 RETURN p_action;
END $$;
REVOKE ALL ON FUNCTION public.hc_v7_family_links(),public.hc_v7_manage_link(uuid,uuid,text,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hc_v7_family_links(),public.hc_v7_manage_link(uuid,uuid,text,text,text) TO authenticated;
COMMIT;
