begin;
set local role authenticated;
select test_as(1);
select hc_set_user_permissions(test_uuid(3),'{"attendance_delegate":true,"parent_link_manage":true,"complaints_view":true}');
reset role;
select test_assert(exists(select from hc_user_permissions where user_id=test_uuid(3) and permission='attendance_delegate' and enabled),'permission saved');
do $$begin
begin insert into hc_user_permissions(user_id,permission,enabled) values(test_uuid(3),'invalid_key',true);
raise exception 'Invalid key accepted';exception when check_violation then null;end;
end $$;
rollback;
