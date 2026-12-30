create table public.registration_requests(user_id uuid primary key, requested_role text,status text,hc_archived boolean default false);
