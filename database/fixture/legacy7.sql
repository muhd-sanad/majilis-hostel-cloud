alter table public.hc_user_permissions add constraint hc_user_permissions_permission_check check(permission in ('attendance_manage','attendance_delegate'));
