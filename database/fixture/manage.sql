begin;
insert into guardian_links values(test_uuid(1102),test_uuid(6),true,'Mother');
do $$
declare v text; n int;
begin
set local role authenticated;perform test_as(1);
select j->>'revision' into v from jsonb_array_elements(hc_v7_family_links()) j where j->>'student_id'=test_uuid(1101)::text and j->>'parent_id'=test_uuid(6)::text;
perform test_as(6);
begin perform hc_v7_manage_link(test_uuid(6),test_uuid(1101),v,'unlink',null);raise exception 'Access';exception when raise_exception then if sqlerrm<>'Active Master required' then raise; end if;end;
perform test_as(1);
perform hc_v7_manage_link(test_uuid(6),test_uuid(1101),v,'edit','Father');
begin perform hc_v7_manage_link(test_uuid(6),test_uuid(1101),v,'unlink',null);raise exception 'stale';exception when raise_exception then if sqlerrm not like 'Link changed%' then raise;end if;end;
select j->>'revision' into v from jsonb_array_elements(hc_v7_family_links()) j where j->>'relationship'='Father';
perform hc_v7_manage_link(test_uuid(6),test_uuid(1101),v,'unlink',null);
perform test_as(6);
perform test_assert(not can_access_student(test_uuid(1101)) and can_access_student(test_uuid(1102)),'other child retained');
perform test_as(1);
perform hc_v7_fee_create(test_uuid(1101),'After unlink',100,current_date+1);
reset role;
perform test_assert(not exists(select from hc_notifications where user_id=test_uuid(6) and body like '%After unlink%'),'no further notice');
end $$;
rollback;
