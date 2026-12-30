select count(*) as qr_count,count(distinct token) as unique_tokens from hc_v7_qr_credentials;
select status,count(*) from hc_daily_attendance group by status order by status;
select count(*) as active_assignments from hc_v7_attendance_assignments where revoked_at is null and expires_at>now();
select count(*) as fee_demands from hc_v7_fees;
select count(*) as payments,sum(amount) as total_paid from hc_v7_payments;
select count(*) as overdue_alerts from hc_v7_overdue_alerts;
select count(*) as fee_audit_records from hc_v7_fee_audit;
select count(*) as meal_responses from hc_v7_meal_choices;
select count(*) as independent_parent_notifications from hc_notifications where user_id=test_uuid(6) and hc_v7_deleted_at is null;
