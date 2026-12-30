-- Synthetic tests only. Explicit role switching simulates Supabase JWT role + user ID.
create function public.test_assert(ok bool,msg text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'ASSERT FAIL: %',msg; end if; end$$;
create function public.test_as(n int) returns void language plpgsql as $$begin perform set_config('request.jwt.claim.sub',test_uuid(n)::text,false); end$$;
create table public.test_values(k text primary key,v text);
grant select,insert,update on public.test_values to authenticated,anon;

do $$
begin
 perform test_assert((select count(*)=300 and count(distinct token)=300 from hc_v7_qr_credentials),'backfill');
 set local role authenticated; perform test_as(101);
 insert into test_values values('qr1','hc-id:'||(select token from hc_v7_my_identity()));
 perform test_assert((select v='hc-id:'||(select token from hc_v7_my_identity()) from test_values where k='qr1'),'stable QR');
 perform test_as(102); insert into test_values values('qr2','hc-id:'||(select token from hc_v7_my_identity()));
 perform test_assert((select v from test_values where k='qr1')<>(select v from test_values where k='qr2'),'unique QR');
 begin perform hc_v7_qr_resolve((select v from test_values where k='qr1')); raise exception 'ASSERT FAIL: student scanner'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 begin perform count(*) from hc_v7_qr_credentials; raise exception 'ASSERT FAIL: student table access'; exception when insufficient_privilege then null; end;
 reset role; raise notice 'PASS: 300 existing IDs, stable distinct QR, student scanner and table access rejected';
end$$;

do $$
declare t text; r jsonb;
begin
 set local role authenticated; perform test_as(2);
 select v into t from test_values where k='qr1';
 r:=hc_v7_qr_resolve(t); perform test_assert(r->>'status'='eligible' and r->>'course'='Test course','resolve');
 reset role; perform test_assert((select count(*)=0 from hc_v7_attendance_draft),'no write until confirm');
 set local role authenticated; perform test_as(2);
 perform test_assert(hc_v7_confirm_present(test_uuid(2101),t)='present','record QR');
 perform test_assert(hc_v7_confirm_present(test_uuid(2101),t)='already_present','duplicate QR');
 select v into t from test_values where k='qr2'; perform test_assert(hc_v7_confirm_present(test_uuid(2102),t)='present','mixed year');
 reset role; insert into hc_leave_requests(id,student_id,start_date,end_date,status) values(gen_random_uuid(),test_uuid(2103),(now() at time zone 'Asia/Kolkata')::date,(now() at time zone 'Asia/Kolkata')::date,'approved');
 set local role authenticated; perform test_as(2);
 begin perform hc_v7_confirm_present(test_uuid(2103),null); raise exception 'ASSERT FAIL: leave'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 reset role; raise notice 'PASS: explicit confirmation, duplicate prevention, mixed years, approved leave rejection';
end$$;

do $$
declare n int; a uuid;
begin
 set local role authenticated;
 foreach n in array array[3,4,5,6,100] loop
 perform test_as(n); begin perform hc_v7_assignment_create(test_uuid(100),array['manual'],'all','{}',30); raise exception 'ASSERT FAIL: unauthorized delegation'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 end loop;
 perform test_as(2); a:=hc_v7_assignment_create(test_uuid(100),array['scan','confirm','manual','progress'],'year',array['2'],30);
 insert into test_values values('assignment',a::text); perform test_as(100);
 perform test_assert((select count(*)=100 from hc_v7_register(null)),'scope count');
 begin perform hc_v7_confirm_present(test_uuid(2105),null); raise exception 'ASSERT FAIL: out of scope'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 perform test_assert(hc_v7_confirm_present(test_uuid(2106),null)='present','in scope');
 begin perform hc_stage32_finalize((now() at time zone 'Asia/Kolkata')::date,'[]'); raise exception 'ASSERT FAIL: representative finalization'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 perform test_as(2); perform hc_v7_assignment_revoke(a);
 perform test_as(100); begin perform hc_v7_confirm_present(test_uuid(2100),null); raise exception 'ASSERT FAIL: revoked assignment'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 perform test_as(1); a:=hc_v7_assignment_create(test_uuid(100),array['manual'],'all','{}',30);
 reset role; update hc_v7_attendance_assignments set starts_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' where id=a;
 set local role authenticated; perform test_as(100); begin perform hc_v7_confirm_present(test_uuid(2100),null); raise exception 'ASSERT FAIL: expired assignment'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 reset role; raise notice 'PASS: staff delegation authorization, scoped register + manual confirmation, scope denial, no student finalization, expiry and revocation';
end$$;

do $$
begin
 set local role authenticated; perform test_as(1); perform hc_v7_identity_admin(test_uuid(2102),'regenerate'); perform test_as(2);
 perform test_assert((hc_v7_qr_resolve((select v from test_values where k='qr2'))->>'status')='unavailable','old QR rejected');
 reset role; update hc_account_status set status='blocked' where user_id=test_uuid(101);
 set local role authenticated; perform test_as(2); perform test_assert((hc_v7_qr_resolve((select v from test_values where k='qr1'))->>'status')='unavailable','blocked QR');
 reset role; update hc_account_status set status='active' where user_id=test_uuid(101);
 insert into hc_archived_accounts values(test_uuid(101)); set local role authenticated; perform test_as(2); perform test_assert((hc_v7_qr_resolve((select v from test_values where k='qr1'))->>'status')='unavailable','archived QR');
 reset role; delete from hc_archived_accounts where user_id=test_uuid(101);
 set local role authenticated; perform test_as(2); perform test_assert(hc_stage32_finalize((now() at time zone 'Asia/Kolkata')::date,'[]')=300,'finalize');
 begin perform hc_v7_confirm_present(test_uuid(2104),null); raise exception 'ASSERT FAIL: finalized edit'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 reset role; perform test_assert((select count(*)=3 from hc_daily_attendance where status='present'),'shared draft merged'); perform test_assert((select count(*)=1 from hc_daily_attendance where status='on_leave'),'leave preserved');
 raise notice 'PASS: regeneration, block/archive rejection, shared drafts finalized, leave preserved, finalized edits rejected';
end$$;

do $$
declare f uuid; n int;
begin
 set local role authenticated; perform test_as(1);
 f:=hc_v7_fee_create(test_uuid(1101),'Synthetic fee',100,(now() at time zone 'Asia/Kolkata')::date-1);
 perform hc_v7_fee_pay_once(f,40,test_uuid(9998)); perform hc_v7_fee_pay_once(f,40,test_uuid(9998));
 begin perform hc_v7_fee_pay_once(f,70,test_uuid(9999)); raise exception 'ASSERT FAIL: exceeds balance'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 perform test_as(101); perform test_assert((select paid=40 from hc_v7_fee_list() where id=f),'partial and idempotency');
 perform test_as(6); perform test_assert((select count(*)=1 from hc_v7_fee_list()),'verified parent');
 perform test_as(7); perform test_assert((select count(*)=0 from hc_v7_fee_list()),'unverified parent');
 reset role; perform test_assert(hc_v7_overdue_check()=1,'overdue created'); perform test_assert(hc_v7_overdue_check()=0,'dedupe'); perform test_assert((select count(*)=2 from hc_notifications where title='Emergency overdue fee'),'parent mirror');
 perform test_assert((select count(*)=2 from hc_v7_fee_audit where fee_id=f),'demand and payment audit');
 set local role authenticated; perform test_as(1); perform test_assert(hc_v7_fee_group(array[test_uuid(1102),test_uuid(1103)],'Group',10,(now() at time zone 'Asia/Kolkata')::date+1)=2,'group fees');
 perform hc_v7_fee_pay_once(f,60,test_uuid(9997)); perform test_assert((select status='paid' from hc_v7_fee_list() where id=f),'fully paid');
 reset role; perform test_assert(hc_v7_overdue_check()=0,'paid no reminder'); raise notice 'PASS: group fees, partial/full payment, idempotency, overpayment rejection, audit, parent isolation, overdue dedupe';
end$$;

do $$
declare d date:=(now() at time zone 'Asia/Kolkata')::date+1;
begin
 set local role authenticated; perform test_as(1); perform hc_v7_meal_config(d,array['breakfast','lunch','supper'],least(now()+interval '30 min',(d::timestamp at time zone 'Asia/Kolkata')));
 perform test_as(101); perform hc_v7_meal_submit(d,array['supper']); perform hc_v7_meal_submit(d,array['lunch']);
 perform test_as(6); perform test_assert((select count(*)=1 from hc_v7_meal_report(d)),'parent meal');
 perform test_as(7); perform test_assert((select count(*)=0 from hc_v7_meal_report(d)),'unverified parent meal');
 perform test_as(1); perform hc_v7_meal_close(d); perform test_as(101);
 begin perform hc_v7_meal_submit(d,array['breakfast']); raise exception 'ASSERT FAIL: closed meal'; exception when others then if sqlerrm like 'ASSERT FAIL:%' then raise; end if; end;
 perform hc_v7_notification_delete(null);
 reset role; perform test_assert((select count(*)=1 from hc_v7_meal_choices where student_id=test_uuid(1101) and meal_date=d and meals=array['lunch']),'one revised selection');
 perform test_assert((select count(*)>=1 from hc_notifications where user_id=test_uuid(6) and hc_v7_deleted_at is null),'parent inbox retained');
 raise notice 'PASS: meals edited before close, closed submission rejected, verified parent isolation and independent inbox deletion';
end$$;



