-- Read-only. Compare the row counts before and after the upgrade while writes are paused.
select (select count(*) from public.profiles) profiles,
(select count(*) from public.students) students,
(select count(*) from public.guardian_links) family_links,
(select count(*) from public.hc_daily_attendance) attendance,
(select count(*) from public.hc_v7_qr_credentials) credentials,
(select count(*) from public.hc_v7_payments) payments,
(select sum(amount) from public.hc_v7_payments) paid_inr,
(select count(*) from public.hc_v7_fees) demands,
(select count(*) from public.hc_notifications) inbox,
(select count(*) from public.hc_user_permissions) permissions,
(select count(*) from public.hc_v7_attendance_assignments) assignments,
to_regprocedure('public.hc13_activity(date)') is not null rc13_installed,
exists(select from pg_extension where extname='pg_cron') cron_installed;
