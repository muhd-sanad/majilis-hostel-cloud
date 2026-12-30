begin;
do $$ begin
 set local role authenticated; perform test_as(1);
 perform hc13_grant(test_uuid(3),'{"movement_manage":true}',jsonb_build_object('movement_manage',now()+interval '1 hour'));
 perform test_as(3);
 perform test_assert(hc_has_permission('movement_manage'),'temporary grant');
 reset role;
 update hc_user_permissions set hc13_until=now()-interval '1 second' where user_id=test_uuid(3) and permission='movement_manage';
 set local role authenticated;perform test_as(3);
 perform test_assert(not hc_has_permission('movement_manage'),'expired');
 perform test_as(1);perform hc13_grant(test_uuid(3),'{"movement_manage":true}','{}');
 perform test_as(3);perform test_assert(hc_has_permission('movement_manage'),'permanent');
 perform test_as(1);perform hc13_grant(test_uuid(3),'{"movement_manage":false}','{}');
 perform test_as(3);perform test_assert(not hc_has_permission('movement_manage'),'revoked');
end $$;
rollback;
